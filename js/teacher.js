// ============================================================================
// teacher.js — Logic ทั้งหมดของหน้า teacher.html
// ============================================================================
// ไฟล์นี้ต้องถูกโหลด "หลัง" ไฟล์ต่อไปนี้ใน teacher.html (ตามลำดับ):
//   1. supabase-client.js  -> ต้องสร้าง window.sb = supabase.createClient(...)
//   2. auth.js             -> ต้องมี:
//        window.Auth.getCurrentUser()  (async) คืนค่า
//          { user_id, username, full_name, role, teacher_id, student_id } หรือ null
//        window.Auth.logout()          (async) เคลียร์ session แล้ว redirect ไป index.html
//   3. shared.js           -> ต้องมี:
//        window.Shared.showToast(message, type)         type: 'success'|'error'|'warning'|'info'
//        window.Shared.showConfirm(message, onConfirm)   เปิด popup ยืนยัน (แทน confirm())
//        window.Shared.formatDate(iso)     -> "27/08/2569"
//        window.Shared.formatDateTime(iso) -> "27/08/2569 09:00"
//        window.Shared.statusBadge(status) -> คืน HTML string ของ <span class="badge ...">
//        window.Shared.debounce(fn, delayMs) -> ฟังก์ชันที่หน่วงเวลาก่อนเรียก fn
// ตารางที่ใช้: Activities, ActivityTypes, AcademicYears, ActivityTeachers,
//              Teachers, Students, Users, Participations
// ============================================================================

(function () {
  'use strict';

  const sb = window.sb;

  // ---------------------------------------------------------------- state --
  const state = {
    currentUser: null,
    activities: { all: [], filtered: [], page: 1, pageSize: 10 },
    assign: { all: [], filtered: [], page: 1, pageSize: 10 },
    attendance: { activityId: '', participants: [], filtered: [], page: 1, pageSize: 10 },
    activityTypes: [],
    academicYears: [],
    teachers: [],
  };

  document.addEventListener('DOMContentLoaded', init);

  async function init() {
    state.currentUser = await window.Auth.getCurrentUser();
    if (!state.currentUser || state.currentUser.role !== 'teacher') {
      window.location.href = 'index.html';
      return;
    }

    const nameEl = document.getElementById('userName');
    if (nameEl) nameEl.textContent = state.currentUser.full_name;

    bindTabEvents();
    bindActivityEvents();
    bindAssignEvents();
    bindAttendanceEvents();

    await loadLookups();
    await loadActivities();
  }

  // ------------------------------------------------------------ lookups --
  async function loadLookups() {
    const { data: types, error: typesErr } = await sb
      .from('ActivityTypes').select('*').order('type_name');
    if (typesErr) window.Shared.showToast('โหลดประเภทกิจกรรมไม่สำเร็จ: ' + typesErr.message, 'error');
    state.activityTypes = types || [];
    fillSelect('#fldActivityType', state.activityTypes, 'type_id', 'type_name');
    fillSelect('#filterActivityType', state.activityTypes, 'type_id', 'type_name', true);

    const { data: years, error: yearsErr } = await sb
      .from('AcademicYears').select('*').order('year_name', { ascending: false });
    if (yearsErr) window.Shared.showToast('โหลดปีการศึกษาไม่สำเร็จ: ' + yearsErr.message, 'error');
    state.academicYears = years || [];
    fillSelect('#fldActivityYear', state.academicYears, 'year_id', 'year_name');

    const { data: teachers, error: teachersErr } = await sb
      .from('Teachers').select('teacher_id, Users(full_name)');
    if (teachersErr) window.Shared.showToast('โหลดรายชื่อครูไม่สำเร็จ: ' + teachersErr.message, 'error');
    state.teachers = (teachers || []).map(t => ({
      teacher_id: t.teacher_id,
      full_name: t.Users ? t.Users.full_name : '-',
    }));
    fillSelect('#fldAssignTeacher', state.teachers, 'teacher_id', 'full_name');
  }

  function fillSelect(selector, items, valueKey, labelKey, keepFirstOption) {
    const el = document.querySelector(selector);
    if (!el) return;
    const firstOption = keepFirstOption ? el.querySelector('option') : null;
    el.innerHTML = '';
    if (firstOption) el.appendChild(firstOption);
    items.forEach(item => {
      const opt = document.createElement('option');
      opt.value = item[valueKey];
      opt.textContent = item[labelKey];
      el.appendChild(opt);
    });
  }

  // ---------------------------------------------------------------- tabs --
  function bindTabEvents() {
    document.querySelectorAll('#teacherTabs .tab-btn').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });
  }

  function switchTab(tabName) {
    document.querySelectorAll('#teacherTabs .tab-btn').forEach(b => {
      b.classList.toggle('tab-btn--active', b.dataset.tab === tabName);
    });
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('tab-panel--active'));
    document.getElementById('tab-' + tabName).classList.add('tab-panel--active');

    if (tabName === 'assign' && state.assign.all.length === 0) loadAssignments();
    if (tabName === 'attendance') loadActivityOptionsForAttendance();
  }

  // ============================================================================
  // TAB 1: กิจกรรมทั้งหมด (Activities CRUD)
  // ============================================================================

  async function loadActivities() {
    toggleLoading('activities', true);
    const { data, error } = await sb
      .from('Activities')
      .select('*, ActivityTypes(type_name), AcademicYears(year_name), Participations(participation_id, status)')
      .eq('created_by', state.currentUser.teacher_id)
      .order('start_datetime', { ascending: false });
    toggleLoading('activities', false);

    if (error) {
      window.Shared.showToast('โหลดข้อมูลกิจกรรมไม่สำเร็จ: ' + error.message, 'error');
      return;
    }

    state.activities.all = data || [];
    updateActivityStats();
    applyActivityFilters();
  }

  function updateActivityStats() {
    const all = state.activities.all;
    setText('statTotalActivities', all.length);
    setText('statOngoing', all.filter(a => a.status === 'active').length);
    setText('statCompleted', all.filter(a => a.status === 'completed').length);
    const totalParticipants = all.reduce((sum, a) => sum + (a.Participations ? a.Participations.length : 0), 0);
    setText('statParticipants', totalParticipants);
  }

  function applyActivityFilters() {
    const q = getVal('searchActivities').trim().toLowerCase();
    const typeFilter = getVal('filterActivityType');
    const statusFilter = getVal('filterActivityStatus');

    state.activities.filtered = state.activities.all.filter(a => {
      const matchQ = !q || a.name.toLowerCase().includes(q);
      const matchType = !typeFilter || String(a.type_id) === typeFilter;
      const matchStatus = !statusFilter || a.status === statusFilter;
      return matchQ && matchType && matchStatus;
    });
    state.activities.page = 1;
    renderActivitiesTable();
  }

  function renderActivitiesTable() {
    const { filtered, pageSize } = state.activities;
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    state.activities.page = Math.min(state.activities.page, totalPages);
    const start = (state.activities.page - 1) * pageSize;
    const pageItems = filtered.slice(start, start + pageSize);

    const tbody = document.getElementById('tblActivitiesBody');
    tbody.innerHTML = pageItems.map(a => `
      <tr>
        <td>${escapeHtml(a.activity_code || '-')}</td>
        <td>${escapeHtml(a.name)}</td>
        <td>${escapeHtml(a.ActivityTypes ? a.ActivityTypes.type_name : '-')}</td>
        <td>${window.Shared.formatDateTime(a.start_datetime)}</td>
        <td>${escapeHtml(a.location || '-')}</td>
        <td>${a.Participations ? a.Participations.length : 0} / ${a.max_participants || '-'}</td>
        <td>${window.Shared.statusBadge(a.status)}</td>
        <td class="table-actions">
          <button class="icon-btn" data-action="edit-activity" data-id="${a.activity_id}" title="แก้ไข">
            <img src="https://cdn-icons-png.flaticon.com/512/1828/1828911.png" alt="แก้ไข">
          </button>
          <button class="icon-btn icon-btn--danger" data-action="delete-activity" data-id="${a.activity_id}" title="ลบ">
            <img src="https://cdn-icons-png.flaticon.com/512/1214/1214428.png" alt="ลบ">
          </button>
        </td>
      </tr>
    `).join('');

    document.getElementById('activitiesEmpty').hidden = filtered.length !== 0;
    document.getElementById('tblActivities').hidden = filtered.length === 0;
    setText('pgInfo', `หน้า ${state.activities.page} / ${totalPages}`);
    document.getElementById('pgPrev').disabled = state.activities.page <= 1;
    document.getElementById('pgNext').disabled = state.activities.page >= totalPages;

    tbody.querySelectorAll('[data-action="edit-activity"]').forEach(b =>
      b.addEventListener('click', () => openActivityModal(Number(b.dataset.id))));
    tbody.querySelectorAll('[data-action="delete-activity"]').forEach(b =>
      b.addEventListener('click', () => confirmDeleteActivity(Number(b.dataset.id))));
  }

  function bindActivityEvents() {
    document.getElementById('searchActivities').addEventListener('input', window.Shared.debounce(applyActivityFilters, 300));
    document.getElementById('filterActivityType').addEventListener('change', applyActivityFilters);
    document.getElementById('filterActivityStatus').addEventListener('change', applyActivityFilters);

    document.getElementById('pgPrev').addEventListener('click', () => { state.activities.page--; renderActivitiesTable(); });
    document.getElementById('pgNext').addEventListener('click', () => { state.activities.page++; renderActivitiesTable(); });

    document.getElementById('btnAddActivity').addEventListener('click', () => openActivityModal(null));
    document.getElementById('btnAddActivityEmpty').addEventListener('click', () => openActivityModal(null));
    document.getElementById('modalActivityClose').addEventListener('click', closeActivityModal);
    document.getElementById('btnCancelActivity').addEventListener('click', closeActivityModal);
    document.getElementById('formActivity').addEventListener('submit', saveActivity);
  }

  function openActivityModal(activityId) {
    const modal = document.getElementById('modalActivity');
    const form = document.getElementById('formActivity');
    form.reset();

    if (activityId) {
      const a = state.activities.all.find(x => x.activity_id === activityId);
      setText('modalActivityTitle', 'แก้ไขกิจกรรม');
      document.getElementById('fldActivityId').value = a.activity_id;
      document.getElementById('fldActivityName').value = a.name;
      document.getElementById('fldActivityType').value = a.type_id;
      document.getElementById('fldActivityYear').value = a.year_id;
      document.getElementById('fldActivityStart').value = toDatetimeLocal(a.start_datetime);
      document.getElementById('fldActivityEnd').value = toDatetimeLocal(a.end_datetime);
      document.getElementById('fldActivityLocation').value = a.location || '';
      document.getElementById('fldActivityMax').value = a.max_participants || '';
      document.getElementById('fldActivityDesc').value = a.description || '';
    } else {
      setText('modalActivityTitle', 'เพิ่มกิจกรรมใหม่');
      document.getElementById('fldActivityId').value = '';
    }
    modal.hidden = false;
  }

  function closeActivityModal() {
    document.getElementById('modalActivity').hidden = true;
  }

  async function saveActivity(e) {
    e.preventDefault();
    const id = getVal('fldActivityId');
    const payload = {
      name: getVal('fldActivityName').trim(),
      type_id: Number(getVal('fldActivityType')),
      year_id: Number(getVal('fldActivityYear')),
      start_datetime: getVal('fldActivityStart'),
      end_datetime: getVal('fldActivityEnd'),
      location: getVal('fldActivityLocation').trim(),
      max_participants: Number(getVal('fldActivityMax')) || null,
      description: getVal('fldActivityDesc').trim(),
    };

    if (new Date(payload.end_datetime) < new Date(payload.start_datetime)) {
      window.Shared.showToast('วันที่สิ้นสุดต้องอยู่หลังวันที่เริ่มต้น', 'warning');
      return;
    }

    let error;
    if (id) {
      ({ error } = await sb.from('Activities').update(payload).eq('activity_id', id));
    } else {
      payload.status = 'pending';
      payload.created_by = state.currentUser.teacher_id;
      payload.activity_code = 'ACT-' + Date.now();
      ({ error } = await sb.from('Activities').insert(payload));
    }

    if (error) {
      window.Shared.showToast('บันทึกไม่สำเร็จ: ' + error.message, 'error');
      return;
    }

    window.Shared.showToast(id ? 'แก้ไขกิจกรรมสำเร็จ' : 'เพิ่มกิจกรรมสำเร็จ', 'success');
    closeActivityModal();
    await loadActivities();
  }

  function confirmDeleteActivity(activityId) {
    window.Shared.showConfirm(
      'ต้องการลบกิจกรรมนี้ใช่หรือไม่? ข้อมูลการลงทะเบียนที่เกี่ยวข้องจะถูกลบด้วย',
      async () => {
        const { error } = await sb.from('Activities').delete().eq('activity_id', activityId);
        if (error) {
          window.Shared.showToast('ลบไม่สำเร็จ: ' + error.message, 'error');
          return;
        }
        window.Shared.showToast('ลบกิจกรรมสำเร็จ', 'success');
        await loadActivities();
      }
    );
  }

  // ============================================================================
  // TAB 2: มอบหมายครูรับผิดชอบ (ActivityTeachers)
  // ============================================================================

  async function loadAssignments() {
    if (state.activities.all.length === 0) {
      state.assign.all = [];
      renderAssignTable();
      return;
    }

    toggleLoading('assign', true);
    const activityIds = state.activities.all.map(a => a.activity_id);
    const { data, error } = await sb
      .from('ActivityTeachers')
      .select('activity_id, teacher_id, role_in_activity, Activities(name), Teachers(Users(full_name))')
      .in('activity_id', activityIds);
    toggleLoading('assign', false);

    if (error) {
      window.Shared.showToast('โหลดข้อมูลการมอบหมายไม่สำเร็จ: ' + error.message, 'error');
      return;
    }

    state.assign.all = data || [];
    fillSelect('#fldAssignActivity', state.activities.all, 'activity_id', 'name');
    applyAssignFilters();
  }

  function applyAssignFilters() {
    const q = getVal('searchAssign').trim().toLowerCase();
    state.assign.filtered = state.assign.all.filter(x =>
      !q || (x.Activities && x.Activities.name.toLowerCase().includes(q)));
    state.assign.page = 1;
    renderAssignTable();
  }

  function renderAssignTable() {
    const { filtered, pageSize } = state.assign;
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    state.assign.page = Math.min(state.assign.page, totalPages);
    const start = (state.assign.page - 1) * pageSize;
    const pageItems = filtered.slice(start, start + pageSize);

    const tbody = document.getElementById('tblAssignBody');
    tbody.innerHTML = pageItems.map(x => `
      <tr>
        <td>${escapeHtml(x.Activities ? x.Activities.name : '-')}</td>
        <td>${escapeHtml(x.Teachers && x.Teachers.Users ? x.Teachers.Users.full_name : '-')}</td>
        <td>${escapeHtml(x.role_in_activity || '-')}</td>
        <td class="table-actions">
          <button class="icon-btn icon-btn--danger" data-action="delete-assign"
            data-activity="${x.activity_id}" data-teacher="${x.teacher_id}" title="ยกเลิกการมอบหมาย">
            <img src="https://cdn-icons-png.flaticon.com/512/1214/1214428.png" alt="ลบ">
          </button>
        </td>
      </tr>
    `).join('');

    document.getElementById('assignEmpty').hidden = filtered.length !== 0;
    document.getElementById('tblAssign').hidden = filtered.length === 0;
    setText('pgAssignInfo', `หน้า ${state.assign.page} / ${totalPages}`);
    document.getElementById('pgAssignPrev').disabled = state.assign.page <= 1;
    document.getElementById('pgAssignNext').disabled = state.assign.page >= totalPages;

    tbody.querySelectorAll('[data-action="delete-assign"]').forEach(b =>
      b.addEventListener('click', () => confirmDeleteAssign(b.dataset.activity, b.dataset.teacher)));
  }

  function bindAssignEvents() {
    document.getElementById('searchAssign').addEventListener('input', window.Shared.debounce(applyAssignFilters, 300));
    document.getElementById('pgAssignPrev').addEventListener('click', () => { state.assign.page--; renderAssignTable(); });
    document.getElementById('pgAssignNext').addEventListener('click', () => { state.assign.page++; renderAssignTable(); });

    document.getElementById('btnAssignTeacher').addEventListener('click', () => {
      document.getElementById('formAssign').reset();
      document.getElementById('modalAssign').hidden = false;
    });
    document.getElementById('modalAssignClose').addEventListener('click', () => { document.getElementById('modalAssign').hidden = true; });
    document.getElementById('btnCancelAssign').addEventListener('click', () => { document.getElementById('modalAssign').hidden = true; });
    document.getElementById('formAssign').addEventListener('submit', saveAssign);
  }

  async function saveAssign(e) {
    e.preventDefault();
    const payload = {
      activity_id: Number(getVal('fldAssignActivity')),
      teacher_id: Number(getVal('fldAssignTeacher')),
      role_in_activity: getVal('fldAssignRole').trim(),
    };

    const { error } = await sb.from('ActivityTeachers').upsert(payload);
    if (error) {
      window.Shared.showToast('มอบหมายไม่สำเร็จ: ' + error.message, 'error');
      return;
    }
    window.Shared.showToast('มอบหมายครูสำเร็จ', 'success');
    document.getElementById('modalAssign').hidden = true;
    await loadAssignments();
  }

  function confirmDeleteAssign(activityId, teacherId) {
    window.Shared.showConfirm('ต้องการยกเลิกการมอบหมายนี้ใช่หรือไม่?', async () => {
      const { error } = await sb.from('ActivityTeachers')
        .delete().eq('activity_id', activityId).eq('teacher_id', teacherId);
      if (error) {
        window.Shared.showToast('ยกเลิกไม่สำเร็จ: ' + error.message, 'error');
        return;
      }
      window.Shared.showToast('ยกเลิกการมอบหมายสำเร็จ', 'success');
      await loadAssignments();
    });
  }

  // ============================================================================
  // TAB 3: เช็กชื่อ / ให้คะแนน / บันทึกชั่วโมง (Participations)
  // ============================================================================

  function loadActivityOptionsForAttendance() {
    fillSelect('#selectActivityForAttendance', state.activities.all, 'activity_id', 'name', true);
  }

  function bindAttendanceEvents() {
    document.getElementById('selectActivityForAttendance').addEventListener('change', loadParticipants);
    document.getElementById('searchAttendance').addEventListener('input', window.Shared.debounce(applyAttendanceFilters, 300));
    document.getElementById('pgAttPrev').addEventListener('click', () => { state.attendance.page--; renderAttendanceTable(); });
    document.getElementById('pgAttNext').addEventListener('click', () => { state.attendance.page++; renderAttendanceTable(); });
    document.getElementById('btnSaveAttendance').addEventListener('click', saveAttendance);
  }

  async function loadParticipants() {
    const activityId = getVal('selectActivityForAttendance');
    state.attendance.activityId = activityId;

    if (!activityId) {
      state.attendance.participants = [];
      state.attendance.filtered = [];
      renderAttendanceTable();
      return;
    }

    toggleLoading('attendance', true);
    const { data, error } = await sb
      .from('Participations')
      .select('participation_id, status, check_in_time, score, hours, Students(student_id, student_code, Users(full_name))')
      .eq('activity_id', activityId);
    toggleLoading('attendance', false);

    if (error) {
      window.Shared.showToast('โหลดรายชื่อนักเรียนไม่สำเร็จ: ' + error.message, 'error');
      return;
    }

    state.attendance.participants = data || [];
    applyAttendanceFilters();
  }

  function applyAttendanceFilters() {
    const q = getVal('searchAttendance').trim().toLowerCase();
    state.attendance.filtered = state.attendance.participants.filter(p => {
      const name = p.Students && p.Students.Users ? p.Students.Users.full_name.toLowerCase() : '';
      const code = p.Students ? String(p.Students.student_code).toLowerCase() : '';
      return !q || name.includes(q) || code.includes(q);
    });
    state.attendance.page = 1;
    renderAttendanceTable();
  }

  function renderAttendanceTable() {
    const { filtered, pageSize, activityId } = state.attendance;
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    state.attendance.page = Math.min(state.attendance.page, totalPages);
    const start = (state.attendance.page - 1) * pageSize;
    const pageItems = filtered.slice(start, start + pageSize);

    const tbody = document.getElementById('tblAttendanceBody');
    tbody.innerHTML = pageItems.map(p => `
      <tr data-participation-id="${p.participation_id}">
        <td>${escapeHtml(p.Students ? p.Students.student_code : '-')}</td>
        <td>${escapeHtml(p.Students && p.Students.Users ? p.Students.Users.full_name : '-')}</td>
        <td><input type="checkbox" class="fld-checkin" ${p.status === 'attended' ? 'checked' : ''}></td>
        <td><input type="number" class="fld-score" min="0" max="100" value="${p.score != null ? p.score : ''}" style="width:70px"></td>
        <td><input type="number" class="fld-hours" min="0" step="0.5" value="${p.hours != null ? p.hours : ''}" style="width:70px"></td>
        <td>${window.Shared.statusBadge(p.status)}</td>
      </tr>
    `).join('');

    document.getElementById('attendanceEmpty').hidden = filtered.length !== 0 || !!activityId;
    document.getElementById('tblAttendance').hidden = filtered.length === 0;
    setText('pgAttInfo', `หน้า ${state.attendance.page} / ${totalPages}`);
    document.getElementById('pgAttPrev').disabled = state.attendance.page <= 1;
    document.getElementById('pgAttNext').disabled = state.attendance.page >= totalPages;
  }

  async function saveAttendance() {
    const rows = document.querySelectorAll('#tblAttendanceBody tr');
    const updates = Array.from(rows).map(row => {
      const participationId = Number(row.dataset.participationId);
      const checkedIn = row.querySelector('.fld-checkin').checked;
      const score = row.querySelector('.fld-score').value;
      const hours = row.querySelector('.fld-hours').value;
      return {
        participation_id: participationId,
        status: checkedIn ? 'attended' : 'registered',
        check_in_time: checkedIn ? new Date().toISOString() : null,
        score: score === '' ? null : Number(score),
        hours: hours === '' ? null : Number(hours),
      };
    });

    if (updates.length === 0) {
      window.Shared.showToast('ไม่มีรายการให้บันทึก', 'warning');
      return;
    }

    const { error } = await sb.from('Participations').upsert(updates);
    if (error) {
      window.Shared.showToast('บันทึกผลไม่สำเร็จ: ' + error.message, 'error');
      return;
    }
    window.Shared.showToast('บันทึกผลสำเร็จ', 'success');
    await loadParticipants();
  }

  // ------------------------------------------------------------- helpers --
  function toggleLoading(section, isLoading) {
    const map = {
      activities: ['tblActivities', 'activitiesSkeleton'],
      assign: ['tblAssign', 'assignSkeleton'],
      attendance: ['tblAttendance', 'attendanceSkeleton'],
    };
    const [tableId, skeletonId] = map[section];
    document.getElementById(tableId).hidden = isLoading;
    document.getElementById(skeletonId).hidden = !isLoading;
  }

  function toDatetimeLocal(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str).replace(/[&<>"']/g, s => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[s]));
  }

  function getVal(id) {
    const el = document.getElementById(id);
    return el ? el.value : '';
  }

  function setText(id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  }


})();