(function () {
  'use strict';

  const sb = window.sb;

  const state = {
    currentUser: null,
    users: { all: [], filtered: [], page: 1, pageSize: 10 },
    types: { all: [], filtered: [], page: 1, pageSize: 10 },
    years: { all: [], filtered: [], page: 1, pageSize: 10 },
    activityCountsByType: {},
    pendingDelete: null,
  };

  document.addEventListener('DOMContentLoaded', init);

  async function init() {
    state.currentUser = await window.Auth.getCurrentUser();
    if (!state.currentUser || state.currentUser.role !== 'admin') {
      window.location.href = 'index.html';
      return;
    }
    setText('userName', state.currentUser.full_name);

    bindTabEvents();
    bindUserEvents();
    bindTypeEvents();
    bindYearEvents();

    await loadUsers();
    await loadTypes();
    await loadYears();
  }

  function bindTabEvents() {
    document.querySelectorAll('#adminTabs .tab-btn').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });
  }

  function switchTab(tabName) {
    document.querySelectorAll('#adminTabs .tab-btn').forEach(b => {
      b.classList.toggle('tab-btn--active', b.dataset.tab === tabName);
    });
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('tab-panel--active'));
    document.getElementById('tab-' + tabName).classList.add('tab-panel--active');
  }

  // ============================================================================
  // TAB 1: จัดการผู้ใช้ (Users)
  // ============================================================================

  async function loadUsers() {
    toggleLoading('tblUsers', 'usersSkeleton', false);
    const { data, error } = await sb
      .from('Users')
      .select('*, Students(class_room, student_code), Teachers(teacher_code)')
      .order('user_id', { ascending: false });
    toggleLoading('tblUsers', 'usersSkeleton', true);

    if (error) {
      window.Shared.showToast('โหลดข้อมูลผู้ใช้ไม่สำเร็จ: ' + error.message, 'error');
      return;
    }

    state.users.all = data || [];
    updateUserStats();
    applyUserFilters();
  }

  function updateUserStats() {
    const all = state.users.all;
    setText('statTotalUsers', all.length);
    setText('statTotalStudents', all.filter(u => u.role === 'student').length);
    setText('statTotalTeachers', all.filter(u => u.role === 'teacher').length);
    drawUserRoleChart(all);
  }

  function drawUserRoleChart(users) {
    const counts = {
      admin: users.filter(u => u.role === 'admin').length,
      teacher: users.filter(u => u.role === 'teacher').length,
      student: users.filter(u => u.role === 'student').length,
    };
    drawBarChart('chartUsersByRole', Object.keys(counts), Object.values(counts));
  }

  function applyUserFilters() {
    const q = getVal('searchUsers').trim().toLowerCase();
    const roleFilter = getVal('filterUserRole');
    state.users.filtered = state.users.all.filter(u => {
      const matchQ = !q || u.username.toLowerCase().includes(q) || u.full_name.toLowerCase().includes(q);
      const matchRole = !roleFilter || u.role === roleFilter;
      return matchQ && matchRole;
    });
    state.users.page = 1;
    renderUsersTable();
  }

  function renderUsersTable() {
    const { filtered, pageSize } = state.users;
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    state.users.page = Math.min(state.users.page, totalPages);
    const start = (state.users.page - 1) * pageSize;
    const pageItems = filtered.slice(start, start + pageSize);

    document.getElementById('tblUsersBody').innerHTML = pageItems.map(u => `
      <tr>
        <td>${escapeHtml(u.username)}</td>
        <td>${escapeHtml(u.full_name)}</td>
        <td>${escapeHtml(u.email || '-')}</td>
        <td>${roleBadge(u.role)}</td>
        <td>${escapeHtml(u.Students ? (u.Students.student_code + ' / ' + (u.Students.class_room || '-')) : (u.Teachers ? u.Teachers.teacher_code : '-'))}</td>
        <td class="table-actions">
          <button class="icon-btn" data-action="edit-user" data-id="${u.user_id}" title="แก้ไข">
            <img src="https://cdn-icons-png.flaticon.com/512/1828/1828911.png" alt="แก้ไข">
          </button>
          <button class="icon-btn icon-btn--danger" data-action="delete-user" data-id="${u.user_id}" title="ลบ">
            <img src="https://cdn-icons-png.flaticon.com/512/1214/1214428.png" alt="ลบ">
          </button>
        </td>
      </tr>
    `).join('');

    document.getElementById('usersEmpty').hidden = filtered.length !== 0;
    document.getElementById('tblUsers').hidden = filtered.length === 0;
    setText('pgUserInfo', `หน้า ${state.users.page} / ${totalPages}`);
    document.getElementById('pgUserPrev').disabled = state.users.page <= 1;
    document.getElementById('pgUserNext').disabled = state.users.page >= totalPages;

    document.querySelectorAll('[data-action="edit-user"]').forEach(b =>
      b.addEventListener('click', () => openUserModal(Number(b.dataset.id))));
    document.querySelectorAll('[data-action="delete-user"]').forEach(b =>
      b.addEventListener('click', () => confirmDeleteUser(Number(b.dataset.id))));
  }

  function roleBadge(role) {
    const map = {
      admin: { label: 'ผู้ดูแลระบบ', cls: 'badge--blue' },
      teacher: { label: 'ครู', cls: 'badge--green' },
      student: { label: 'นักเรียน', cls: 'badge--yellow' },
    };
    const item = map[role] || { label: role, cls: 'badge--gray' };
    return `<span class="badge ${item.cls}">${item.label}</span>`;
  }

  function bindUserEvents() {
    document.getElementById('searchUsers').addEventListener('input', window.Shared.debounce(applyUserFilters, 300));
    document.getElementById('filterUserRole').addEventListener('change', applyUserFilters);
    document.getElementById('pgUserPrev').addEventListener('click', () => { state.users.page--; renderUsersTable(); });
    document.getElementById('pgUserNext').addEventListener('click', () => { state.users.page++; renderUsersTable(); });

    document.getElementById('btnAddUser').addEventListener('click', () => openUserModal(null));
    document.getElementById('btnAddUserEmpty').addEventListener('click', () => openUserModal(null));
    document.getElementById('modalUserClose').addEventListener('click', closeUserModal);
    document.getElementById('btnCancelUser').addEventListener('click', closeUserModal);
    document.getElementById('formUser').addEventListener('submit', saveUser);
    document.getElementById('fldUserRole').addEventListener('change', toggleRoleFields);
  }

  function toggleRoleFields() {
    const role = getVal('fldUserRole');
    document.getElementById('studentFieldsGroup').hidden = role !== 'student';
    document.getElementById('teacherFieldsGroup').hidden = role !== 'teacher';
  }

  function openUserModal(userId) {
    const form = document.getElementById('formUser');
    form.reset();
    document.getElementById('fldUserPassword').required = !userId;

    if (userId) {
      const u = state.users.all.find(x => x.user_id === userId);
      setText('modalUserTitle', 'แก้ไขผู้ใช้');
      document.getElementById('fldUserId').value = u.user_id;
      document.getElementById('fldUserUsername').value = u.username;
      document.getElementById('fldUserFullname').value = u.full_name;
      document.getElementById('fldUserEmail').value = u.email || '';
      document.getElementById('fldUserRole').value = u.role;
      if (u.Students) {
        document.getElementById('fldStudentCode').value = u.Students.student_code || '';
        document.getElementById('fldClassRoom').value = u.Students.class_room || '';
      }
      if (u.Teachers) {
        document.getElementById('fldTeacherCode').value = u.Teachers.teacher_code || '';
      }
    } else {
      setText('modalUserTitle', 'เพิ่มผู้ใช้ใหม่');
      document.getElementById('fldUserId').value = '';
      document.getElementById('fldUserRole').value = 'student';
    }
    toggleRoleFields();
    document.getElementById('modalUser').hidden = false;
  }

  function closeUserModal() {
    document.getElementById('modalUser').hidden = true;
  }

  async function saveUser(e) {
    e.preventDefault();
    const id = getVal('fldUserId');
    const role = getVal('fldUserRole');
    const password = getVal('fldUserPassword');

    const payload = {
      username: getVal('fldUserUsername').trim(),
      full_name: getVal('fldUserFullname').trim(),
      email: getVal('fldUserEmail').trim(),
      role,
    };
    if (password) payload.password = password;

    let userId = id ? Number(id) : null;
    let error;

    if (userId) {
      ({ error } = await sb.from('Users').update(payload).eq('user_id', userId));
    } else {
      if (!password) {
        window.Shared.showToast('กรุณากรอกรหัสผ่านสำหรับผู้ใช้ใหม่', 'warning');
        return;
      }
      const { data, error: insertErr } = await sb.from('Users').insert(payload).select('user_id').single();
      error = insertErr;
      if (data) userId = data.user_id;
    }

    if (error) {
      window.Shared.showToast('บันทึกไม่สำเร็จ: ' + error.message, 'error');
      return;
    }

    if (role === 'student') {
      await sb.from('Students').upsert({
        student_id: userId,
        student_code: getVal('fldStudentCode').trim(),
        class_room: getVal('fldClassRoom').trim(),
      });
    } else if (role === 'teacher') {
      await sb.from('Teachers').upsert({
        teacher_id: userId,
        teacher_code: getVal('fldTeacherCode').trim(),
      });
    }

    window.Shared.showToast(id ? 'แก้ไขผู้ใช้สำเร็จ' : 'เพิ่มผู้ใช้สำเร็จ', 'success');
    closeUserModal();
    await loadUsers();
  }

  function confirmDeleteUser(userId) {
    window.Shared.showConfirm('ต้องการลบผู้ใช้นี้ใช่หรือไม่? ข้อมูลที่เกี่ยวข้องทั้งหมดจะถูกลบด้วย', async () => {
      await sb.from('Students').delete().eq('student_id', userId);
      await sb.from('Teachers').delete().eq('teacher_id', userId);
      const { error } = await sb.from('Users').delete().eq('user_id', userId);
      if (error) {
        window.Shared.showToast('ลบไม่สำเร็จ: ' + error.message, 'error');
        return;
      }
      window.Shared.showToast('ลบผู้ใช้สำเร็จ', 'success');
      await loadUsers();
    });
  }

  // ============================================================================
  // TAB 2: ประเภทกิจกรรม (ActivityTypes)
  // ============================================================================

  async function loadTypes() {
    toggleLoading('tblTypes', 'typesSkeleton', false);
    const { data: types, error } = await sb.from('ActivityTypes').select('*').order('type_name');
    const { data: activities } = await sb.from('Activities').select('type_id');
    toggleLoading('tblTypes', 'typesSkeleton', true);

    if (error) {
      window.Shared.showToast('โหลดประเภทกิจกรรมไม่สำเร็จ: ' + error.message, 'error');
      return;
    }

    state.activityCountsByType = {};
    (activities || []).forEach(a => {
      state.activityCountsByType[a.type_id] = (state.activityCountsByType[a.type_id] || 0) + 1;
    });

    state.types.all = types || [];
    applyTypeFilters();
  }

  function applyTypeFilters() {
    const q = getVal('searchTypes').trim().toLowerCase();
    state.types.filtered = state.types.all.filter(t => !q || t.type_name.toLowerCase().includes(q));
    state.types.page = 1;
    renderTypesTable();
  }

  function renderTypesTable() {
    const { filtered, pageSize } = state.types;
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    state.types.page = Math.min(state.types.page, totalPages);
    const start = (state.types.page - 1) * pageSize;
    const pageItems = filtered.slice(start, start + pageSize);

    document.getElementById('tblTypesBody').innerHTML = pageItems.map((t, i) => `
      <tr>
        <td>${start + i + 1}</td>
        <td>${escapeHtml(t.type_name)}</td>
        <td>${state.activityCountsByType[t.type_id] || 0}</td>
        <td class="table-actions">
          <button class="icon-btn" data-action="edit-type" data-id="${t.type_id}" title="แก้ไข">
            <img src="https://cdn-icons-png.flaticon.com/512/1828/1828911.png" alt="แก้ไข">
          </button>
          <button class="icon-btn icon-btn--danger" data-action="delete-type" data-id="${t.type_id}" title="ลบ">
            <img src="https://cdn-icons-png.flaticon.com/512/1214/1214428.png" alt="ลบ">
          </button>
        </td>
      </tr>
    `).join('');

    document.getElementById('typesEmpty').hidden = filtered.length !== 0;
    document.getElementById('tblTypes').hidden = filtered.length === 0;
    setText('pgTypeInfo', `หน้า ${state.types.page} / ${totalPages}`);
    document.getElementById('pgTypePrev').disabled = state.types.page <= 1;
    document.getElementById('pgTypeNext').disabled = state.types.page >= totalPages;

    document.querySelectorAll('[data-action="edit-type"]').forEach(b =>
      b.addEventListener('click', () => openTypeModal(Number(b.dataset.id))));
    document.querySelectorAll('[data-action="delete-type"]').forEach(b =>
      b.addEventListener('click', () => confirmDeleteType(Number(b.dataset.id))));
  }

  function bindTypeEvents() {
    document.getElementById('searchTypes').addEventListener('input', window.Shared.debounce(applyTypeFilters, 300));
    document.getElementById('pgTypePrev').addEventListener('click', () => { state.types.page--; renderTypesTable(); });
    document.getElementById('pgTypeNext').addEventListener('click', () => { state.types.page++; renderTypesTable(); });

    document.getElementById('btnAddType').addEventListener('click', () => openTypeModal(null));
    document.getElementById('btnAddTypeEmpty').addEventListener('click', () => openTypeModal(null));
    document.getElementById('modalTypeClose').addEventListener('click', () => { document.getElementById('modalType').hidden = true; });
    document.getElementById('btnCancelType').addEventListener('click', () => { document.getElementById('modalType').hidden = true; });
    document.getElementById('formType').addEventListener('submit', saveType);
  }

  function openTypeModal(typeId) {
    const form = document.getElementById('formType');
    form.reset();
    if (typeId) {
      const t = state.types.all.find(x => x.type_id === typeId);
      setText('modalTypeTitle', 'แก้ไขประเภทกิจกรรม');
      document.getElementById('fldTypeId').value = t.type_id;
      document.getElementById('fldTypeName').value = t.type_name;
    } else {
      setText('modalTypeTitle', 'เพิ่มประเภทกิจกรรม');
      document.getElementById('fldTypeId').value = '';
    }
    document.getElementById('modalType').hidden = false;
  }

  async function saveType(e) {
    e.preventDefault();
    const id = getVal('fldTypeId');
    const payload = { type_name: getVal('fldTypeName').trim() };

    let error;
    if (id) {
      ({ error } = await sb.from('ActivityTypes').update(payload).eq('type_id', id));
    } else {
      ({ error } = await sb.from('ActivityTypes').insert(payload));
    }

    if (error) {
      window.Shared.showToast('บันทึกไม่สำเร็จ: ' + error.message, 'error');
      return;
    }
    window.Shared.showToast(id ? 'แก้ไขประเภทกิจกรรมสำเร็จ' : 'เพิ่มประเภทกิจกรรมสำเร็จ', 'success');
    document.getElementById('modalType').hidden = true;
    await loadTypes();
  }

  function confirmDeleteType(typeId) {
    window.Shared.showConfirm('ต้องการลบประเภทกิจกรรมนี้ใช่หรือไม่?', async () => {
      const { error } = await sb.from('ActivityTypes').delete().eq('type_id', typeId);
      if (error) {
        window.Shared.showToast('ลบไม่สำเร็จ อาจมีกิจกรรมที่ใช้ประเภทนี้อยู่: ' + error.message, 'error');
        return;
      }
      window.Shared.showToast('ลบประเภทกิจกรรมสำเร็จ', 'success');
      await loadTypes();
    });
  }

  // ============================================================================
  // TAB 3: ปีการศึกษา (AcademicYears)
  // ============================================================================

  async function loadYears() {
    toggleLoading('tblYears', 'yearsSkeleton', false);
    const { data, error } = await sb.from('AcademicYears').select('*').order('year_name', { ascending: false });
    toggleLoading('tblYears', 'yearsSkeleton', true);

    if (error) {
      window.Shared.showToast('โหลดปีการศึกษาไม่สำเร็จ: ' + error.message, 'error');
      return;
    }

    state.years.all = data || [];
    const activeYear = state.years.all.find(y => y.is_active);
    setText('statActiveYear', activeYear ? activeYear.year_name : '-');
    applyYearFilters();
  }

  function applyYearFilters() {
    const q = getVal('searchYears').trim().toLowerCase();
    state.years.filtered = state.years.all.filter(y => !q || y.year_name.toLowerCase().includes(q));
    state.years.page = 1;
    renderYearsTable();
  }

  function renderYearsTable() {
    const { filtered, pageSize } = state.years;
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    state.years.page = Math.min(state.years.page, totalPages);
    const start = (state.years.page - 1) * pageSize;
    const pageItems = filtered.slice(start, start + pageSize);

    document.getElementById('tblYearsBody').innerHTML = pageItems.map(y => `
      <tr>
        <td>${escapeHtml(y.year_name)}</td>
        <td>${window.Shared.formatDate(y.start_date)}</td>
        <td>${window.Shared.formatDate(y.end_date)}</td>
        <td>${y.is_active ? '<span class="badge badge--green">ปัจจุบัน</span>' : '<span class="badge badge--gray">-</span>'}</td>
        <td class="table-actions">
          <button class="icon-btn" data-action="edit-year" data-id="${y.year_id}" title="แก้ไข">
            <img src="https://cdn-icons-png.flaticon.com/512/1828/1828911.png" alt="แก้ไข">
          </button>
          <button class="icon-btn icon-btn--danger" data-action="delete-year" data-id="${y.year_id}" title="ลบ">
            <img src="https://cdn-icons-png.flaticon.com/512/1214/1214428.png" alt="ลบ">
          </button>
        </td>
      </tr>
    `).join('');

    document.getElementById('yearsEmpty').hidden = filtered.length !== 0;
    document.getElementById('tblYears').hidden = filtered.length === 0;
    setText('pgYearInfo', `หน้า ${state.years.page} / ${totalPages}`);
    document.getElementById('pgYearPrev').disabled = state.years.page <= 1;
    document.getElementById('pgYearNext').disabled = state.years.page >= totalPages;

    document.querySelectorAll('[data-action="edit-year"]').forEach(b =>
      b.addEventListener('click', () => openYearModal(Number(b.dataset.id))));
    document.querySelectorAll('[data-action="delete-year"]').forEach(b =>
      b.addEventListener('click', () => confirmDeleteYear(Number(b.dataset.id))));
  }

  function bindYearEvents() {
    document.getElementById('searchYears').addEventListener('input', window.Shared.debounce(applyYearFilters, 300));
    document.getElementById('pgYearPrev').addEventListener('click', () => { state.years.page--; renderYearsTable(); });
    document.getElementById('pgYearNext').addEventListener('click', () => { state.years.page++; renderYearsTable(); });

    document.getElementById('btnAddYear').addEventListener('click', () => openYearModal(null));
    document.getElementById('btnAddYearEmpty').addEventListener('click', () => openYearModal(null));
    document.getElementById('modalYearClose').addEventListener('click', () => { document.getElementById('modalYear').hidden = true; });
    document.getElementById('btnCancelYear').addEventListener('click', () => { document.getElementById('modalYear').hidden = true; });
    document.getElementById('formYear').addEventListener('submit', saveYear);
  }

  function openYearModal(yearId) {
    const form = document.getElementById('formYear');
    form.reset();
    if (yearId) {
      const y = state.years.all.find(x => x.year_id === yearId);
      setText('modalYearTitle', 'แก้ไขปีการศึกษา');
      document.getElementById('fldYearId').value = y.year_id;
      document.getElementById('fldYearName').value = y.year_name;
      document.getElementById('fldYearStart').value = y.start_date;
      document.getElementById('fldYearEnd').value = y.end_date;
      document.getElementById('fldYearActive').checked = !!y.is_active;
    } else {
      setText('modalYearTitle', 'เพิ่มปีการศึกษา');
      document.getElementById('fldYearId').value = '';
    }
    document.getElementById('modalYear').hidden = false;
  }

  async function saveYear(e) {
    e.preventDefault();
    const id = getVal('fldYearId');
    const isActive = document.getElementById('fldYearActive').checked;
    const payload = {
      year_name: getVal('fldYearName').trim(),
      start_date: getVal('fldYearStart'),
      end_date: getVal('fldYearEnd'),
      is_active: isActive,
    };

    if (new Date(payload.end_date) < new Date(payload.start_date)) {
      window.Shared.showToast('วันที่สิ้นสุดต้องอยู่หลังวันที่เริ่มต้น', 'warning');
      return;
    }

    let error;
    if (id) {
      ({ error } = await sb.from('AcademicYears').update(payload).eq('year_id', id));
    } else {
      ({ error } = await sb.from('AcademicYears').insert(payload));
    }

    if (error) {
      window.Shared.showToast('บันทึกไม่สำเร็จ: ' + error.message, 'error');
      return;
    }

    if (isActive) {
      await sb.from('AcademicYears').update({ is_active: false }).neq('year_id', id || -1);
      if (id) await sb.from('AcademicYears').update({ is_active: true }).eq('year_id', id);
    }

    window.Shared.showToast(id ? 'แก้ไขปีการศึกษาสำเร็จ' : 'เพิ่มปีการศึกษาสำเร็จ', 'success');
    document.getElementById('modalYear').hidden = true;
    await loadYears();
  }

  function confirmDeleteYear(yearId) {
    window.Shared.showConfirm('ต้องการลบปีการศึกษานี้ใช่หรือไม่?', async () => {
      const { error } = await sb.from('AcademicYears').delete().eq('year_id', yearId);
      if (error) {
        window.Shared.showToast('ลบไม่สำเร็จ อาจมีกิจกรรมที่ใช้ปีการศึกษานี้อยู่: ' + error.message, 'error');
        return;
      }
      window.Shared.showToast('ลบปีการศึกษาสำเร็จ', 'success');
      await loadYears();
    });
  }

  // ------------------------------------------------------------- chart --
  function drawBarChart(canvasId, labels, values) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const width = canvas.width = canvas.clientWidth || 600;
    const height = canvas.height = 260;
    ctx.clearRect(0, 0, width, height);
    if (labels.length === 0) return;

    const maxVal = Math.max(...values, 1);
    const barWidth = width / (labels.length * 2);
    const bottom = height - 30;

    labels.forEach((label, i) => {
      const val = values[i];
      const barHeight = (val / maxVal) * (height - 60);
      const x = barWidth * (i * 2 + 0.5);
      ctx.fillStyle = '#2563eb';
      ctx.fillRect(x, bottom - barHeight, barWidth, barHeight);
      ctx.fillStyle = '#1f2937';
      ctx.font = '12px Kanit, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(label), x + barWidth / 2, bottom + 16);
      ctx.fillText(String(val), x + barWidth / 2, bottom - barHeight - 6);
    });
  }

  // ------------------------------------------------------------- helpers --
  function toggleLoading(tableId, skeletonId, done) {
    document.getElementById(tableId).hidden = !done;
    document.getElementById(skeletonId).hidden = !!done;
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