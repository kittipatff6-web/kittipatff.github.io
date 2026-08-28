(function () {
  'use strict';

  const sb = window.sb;

  const state = {
    currentUser: null,
    activityTypes: [],
    academicYears: [],
    activities: { all: [], filtered: [], page: 1, pageSize: 10 },
    participation: { rows: [], filtered: [], page: 1, pageSize: 10 },
    students: { all: [], filtered: [], page: 1, pageSize: 10 },
    loadedTabs: {},
  };

  document.addEventListener('DOMContentLoaded', init);

  async function init() {
    state.currentUser = await window.Auth.getCurrentUser();
    if (!state.currentUser) {
      window.location.href = 'index.html';
      return;
    }
    setText('userName', state.currentUser.full_name);
    setText('userRoleLabel', roleLabel(state.currentUser.role));

    bindTabEvents();
    bindFilterEvents();
    bindActivitiesEvents();
    bindParticipationEvents();
    bindStudentsEvents();

    await loadLookups();
    await loadActivitiesTab();
    state.loadedTabs.activities = true;
  }

  function roleLabel(role) {
    return { admin: 'ผู้ดูแลระบบ', teacher: 'ครู', student: 'นักเรียน' }[role] || role;
  }

  async function loadLookups() {
    const { data: types } = await sb.from('ActivityTypes').select('*').order('type_name');
    state.activityTypes = types || [];
    fillSelect('#filterReportType', state.activityTypes, 'type_id', 'type_name', true);

    const { data: years } = await sb.from('AcademicYears').select('*').order('year_name', { ascending: false });
    state.academicYears = years || [];
    fillSelect('#filterReportYear', state.academicYears, 'year_id', 'year_name', true);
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

  function bindTabEvents() {
    document.querySelectorAll('#reportTabs .tab-btn').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });
  }

  function switchTab(tabName) {
    document.querySelectorAll('#reportTabs .tab-btn').forEach(b => {
      b.classList.toggle('tab-btn--active', b.dataset.tab === tabName);
    });
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('tab-panel--active'));
    document.getElementById('tab-' + tabName).classList.add('tab-panel--active');

    if (tabName === 'activities' && !state.loadedTabs.activities) { loadActivitiesTab(); state.loadedTabs.activities = true; }
    if (tabName === 'participation' && !state.loadedTabs.participation) { loadParticipationTab(); state.loadedTabs.participation = true; }
    if (tabName === 'students' && !state.loadedTabs.students) { loadStudentsTab(); state.loadedTabs.students = true; }
  }

  function bindFilterEvents() {
    ['filterReportYear', 'filterReportType', 'filterDateFrom', 'filterDateTo'].forEach(id => {
      document.getElementById(id).addEventListener('change', reloadAllTabs);
    });
    document.getElementById('btnResetFilters').addEventListener('click', () => {
      document.getElementById('filterReportYear').value = '';
      document.getElementById('filterReportType').value = '';
      document.getElementById('filterDateFrom').value = '';
      document.getElementById('filterDateTo').value = '';
      reloadAllTabs();
    });
  }

  function reloadAllTabs() {
    state.loadedTabs = {};
    const activeTab = document.querySelector('#reportTabs .tab-btn--active').dataset.tab;
    if (activeTab === 'activities') { loadActivitiesTab(); state.loadedTabs.activities = true; }
    if (activeTab === 'participation') { loadParticipationTab(); state.loadedTabs.participation = true; }
    if (activeTab === 'students') { loadStudentsTab(); state.loadedTabs.students = true; }
  }

  function matchesGlobalFilters(activity) {
    const yearFilter = getVal('filterReportYear');
    const typeFilter = getVal('filterReportType');
    const dateFrom = getVal('filterDateFrom');
    const dateTo = getVal('filterDateTo');

    if (yearFilter && String(activity.year_id) !== yearFilter) return false;
    if (typeFilter && String(activity.type_id) !== typeFilter) return false;
    if (dateFrom && new Date(activity.start_datetime) < new Date(dateFrom)) return false;
    if (dateTo && new Date(activity.start_datetime) > new Date(dateTo + 'T23:59:59')) return false;
    return true;
  }

  // ============================================================================
  // TAB 1: สรุปกิจกรรมที่จัด
  // ============================================================================

  async function loadActivitiesTab() {
    toggleLoading('activities', 'tblReportActivities', 'activitiesSkeleton');
    const { data, error } = await sb
      .from('Activities')
      .select('*, ActivityTypes(type_name), AcademicYears(year_name), Participations(participation_id, status)')
      .order('start_datetime', { ascending: false });
    toggleLoading('activities', 'tblReportActivities', 'activitiesSkeleton', true);

    if (error) {
      window.Shared.showToast('โหลดข้อมูลกิจกรรมไม่สำเร็จ: ' + error.message, 'error');
      return;
    }

    state.activities.all = data || [];
    const filtered = state.activities.all.filter(matchesGlobalFilters);
    state.activities.filtered = filtered;
    state.activities.page = 1;

    setText('statTotalActivities', filtered.length);
    setText('statCompletedActivities', filtered.filter(a => a.status === 'completed').length);
    setText('statOngoingActivities', filtered.filter(a => a.status === 'active').length);
    const totalParticipants = filtered.reduce((s, a) => s + (a.Participations ? a.Participations.length : 0), 0);
    setText('statAvgParticipants', filtered.length ? Math.round(totalParticipants / filtered.length) : 0);

    renderActivitiesTable();
    drawActivitiesByTypeChart(filtered);
  }

  function renderActivitiesTable() {
    const { filtered, pageSize } = state.activities;
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    state.activities.page = Math.min(state.activities.page, totalPages);
    const start = (state.activities.page - 1) * pageSize;
    const pageItems = filtered.slice(start, start + pageSize);

    document.getElementById('tblReportActivitiesBody').innerHTML = pageItems.map(a => `
      <tr>
        <td>${escapeHtml(a.activity_code || '-')}</td>
        <td>${escapeHtml(a.name)}</td>
        <td>${escapeHtml(a.ActivityTypes ? a.ActivityTypes.type_name : '-')}</td>
        <td>${escapeHtml(a.AcademicYears ? a.AcademicYears.year_name : '-')}</td>
        <td>${window.Shared.formatDateTime(a.start_datetime)}</td>
        <td>${a.Participations ? a.Participations.length : 0}</td>
        <td>${window.Shared.statusBadge(a.status)}</td>
      </tr>
    `).join('');

    document.getElementById('activitiesEmpty').hidden = filtered.length !== 0;
    document.getElementById('tblReportActivities').hidden = filtered.length === 0;
    setText('pgActInfo', `หน้า ${state.activities.page} / ${totalPages}`);
    document.getElementById('pgActPrev').disabled = state.activities.page <= 1;
    document.getElementById('pgActNext').disabled = state.activities.page >= totalPages;
  }

  function bindActivitiesEvents() {
    document.getElementById('pgActPrev').addEventListener('click', () => { state.activities.page--; renderActivitiesTable(); });
    document.getElementById('pgActNext').addEventListener('click', () => { state.activities.page++; renderActivitiesTable(); });
    document.getElementById('btnExportActivities').addEventListener('click', () => {
      exportCsv('รายงานกิจกรรม.csv', state.activities.filtered.map(a => ({
        รหัสกิจกรรม: a.activity_code,
        ชื่อกิจกรรม: a.name,
        ประเภท: a.ActivityTypes ? a.ActivityTypes.type_name : '',
        ปีการศึกษา: a.AcademicYears ? a.AcademicYears.year_name : '',
        วันที่จัด: a.start_datetime,
        ผู้เข้าร่วม: a.Participations ? a.Participations.length : 0,
        สถานะ: a.status,
      })));
    });
  }

  function drawActivitiesByTypeChart(activities) {
    const counts = {};
    activities.forEach(a => {
      const key = a.ActivityTypes ? a.ActivityTypes.type_name : 'ไม่ระบุ';
      counts[key] = (counts[key] || 0) + 1;
    });
    drawBarChart('chartActivitiesByType', Object.keys(counts), Object.values(counts));
  }

  // ============================================================================
  // TAB 2: สถิติการเข้าร่วม
  // ============================================================================

  async function loadParticipationTab() {
    toggleLoading('participation', 'tblParticipation', 'participationSkeleton');
    const { data, error } = await sb
      .from('Activities')
      .select('activity_id, name, type_id, year_id, start_datetime, AcademicYears(year_name), Participations(status)')
      .order('start_datetime', { ascending: false });
    toggleLoading('participation', 'tblParticipation', 'participationSkeleton', true);

    if (error) {
      window.Shared.showToast('โหลดสถิติการเข้าร่วมไม่สำเร็จ: ' + error.message, 'error');
      return;
    }

    const filtered = (data || []).filter(matchesGlobalFilters);

    const rows = filtered.map(a => {
      const parts = a.Participations || [];
      const registered = parts.length;
      const attended = parts.filter(p => p.status === 'attended').length;
      const cancelled = parts.filter(p => p.status === 'cancelled').length;
      const rate = registered ? Math.round((attended / registered) * 100) : 0;
      return { name: a.name, yearName: a.AcademicYears ? a.AcademicYears.year_name : '-', registered, attended, cancelled, rate };
    });

    state.participation.rows = rows;
    state.participation.filtered = rows;
    state.participation.page = 1;

    const totalReg = rows.reduce((s, r) => s + r.registered, 0);
    const totalAttended = rows.reduce((s, r) => s + r.attended, 0);
    setText('statTotalParticipations', totalReg);
    setText('statAttendedCount', totalAttended);
    setText('statAttendanceRate', totalReg ? Math.round((totalAttended / totalReg) * 100) + '%' : '0%');

    renderParticipationTable();
    drawParticipationTrendChart(rows);
    drawParticipationStatusChart(rows);
  }

  function renderParticipationTable() {
    const { filtered, pageSize } = state.participation;
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    state.participation.page = Math.min(state.participation.page, totalPages);
    const start = (state.participation.page - 1) * pageSize;
    const pageItems = filtered.slice(start, start + pageSize);

    document.getElementById('tblParticipationBody').innerHTML = pageItems.map(r => `
      <tr>
        <td>${escapeHtml(r.name)}</td>
        <td>${r.registered}</td>
        <td>${r.attended}</td>
        <td>${r.cancelled}</td>
        <td>${r.rate}%</td>
      </tr>
    `).join('');

    document.getElementById('participationEmpty').hidden = filtered.length !== 0;
    document.getElementById('tblParticipation').hidden = filtered.length === 0;
    setText('pgPartInfo', `หน้า ${state.participation.page} / ${totalPages}`);
    document.getElementById('pgPartPrev').disabled = state.participation.page <= 1;
    document.getElementById('pgPartNext').disabled = state.participation.page >= totalPages;
  }

  function bindParticipationEvents() {
    document.getElementById('pgPartPrev').addEventListener('click', () => { state.participation.page--; renderParticipationTable(); });
    document.getElementById('pgPartNext').addEventListener('click', () => { state.participation.page++; renderParticipationTable(); });
    document.getElementById('btnExportParticipation').addEventListener('click', () => {
      exportCsv('สถิติการเข้าร่วม.csv', state.participation.filtered.map(r => ({
        ชื่อกิจกรรม: r.name,
        ลงทะเบียน: r.registered,
        เข้าร่วมจริง: r.attended,
        ยกเลิก: r.cancelled,
        อัตราการเข้าร่วม: r.rate + '%',
      })));
    });
  }

  function drawParticipationTrendChart(rows) {
    const byYear = {};
    rows.forEach(r => { byYear[r.yearName] = (byYear[r.yearName] || 0) + r.attended; });
    drawBarChart('chartParticipationTrend', Object.keys(byYear), Object.values(byYear));
  }

  function drawParticipationStatusChart(rows) {
    const totals = rows.reduce((acc, r) => {
      acc.registered += r.registered - r.attended - r.cancelled;
      acc.attended += r.attended;
      acc.cancelled += r.cancelled;
      return acc;
    }, { registered: 0, attended: 0, cancelled: 0 });
    drawBarChart('chartParticipationStatus',
      ['Registered', 'Attended', 'Cancelled'],
      [totals.registered, totals.attended, totals.cancelled]);
  }

  // ============================================================================
  // TAB 3: คะแนน/ชั่วโมงสะสมของนักเรียน
  // ============================================================================

  async function loadStudentsTab() {
    toggleLoading('students', 'tblStudentScores', 'studentsSkeleton');
    const { data, error } = await sb
      .from('Students')
      .select('student_id, student_code, class_room, Users(full_name), Participations(status, score, hours, activity_id, Activities(type_id, year_id, start_datetime))');
    toggleLoading('students', 'tblStudentScores', 'studentsSkeleton', true);

    if (error) {
      window.Shared.showToast('โหลดข้อมูลนักเรียนไม่สำเร็จ: ' + error.message, 'error');
      return;
    }

    const rows = (data || []).map(s => {
      const parts = (s.Participations || []).filter(p => p.status === 'attended' && matchesGlobalFilters(p.Activities || {}));
      return {
        student_id: s.student_id,
        student_code: s.student_code,
        class_room: s.class_room,
        full_name: s.Users ? s.Users.full_name : '-',
        count: parts.length,
        score: parts.reduce((sum, p) => sum + (p.score || 0), 0),
        hours: parts.reduce((sum, p) => sum + (p.hours || 0), 0),
      };
    });

    state.students.all = rows;
    populateClassFilter(rows);
    applyStudentFilters();
  }

  function populateClassFilter(rows) {
    const classes = Array.from(new Set(rows.map(r => r.class_room).filter(Boolean))).sort();
    const select = document.getElementById('filterStudentClass');
    const current = select.value;
    select.innerHTML = '<option value="">ทุกห้องเรียน</option>' +
      classes.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
    select.value = current;
  }

  function applyStudentFilters() {
    const q = getVal('searchStudents').trim().toLowerCase();
    const classFilter = getVal('filterStudentClass');
    state.students.filtered = state.students.all.filter(s => {
      const matchQ = !q || s.full_name.toLowerCase().includes(q) || String(s.student_code).toLowerCase().includes(q);
      const matchClass = !classFilter || s.class_room === classFilter;
      return matchQ && matchClass;
    });
    state.students.page = 1;
    renderStudentsTable();
  }

  function renderStudentsTable() {
    const { filtered, pageSize } = state.students;
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    state.students.page = Math.min(state.students.page, totalPages);
    const start = (state.students.page - 1) * pageSize;
    const pageItems = filtered.slice(start, start + pageSize);

    document.getElementById('tblStudentScoresBody').innerHTML = pageItems.map(s => `
      <tr>
        <td>${escapeHtml(s.student_code)}</td>
        <td>${escapeHtml(s.full_name)}</td>
        <td>${escapeHtml(s.class_room || '-')}</td>
        <td>${s.count}</td>
        <td>${s.score}</td>
        <td>${s.hours}</td>
      </tr>
    `).join('');

    document.getElementById('studentsEmpty').hidden = filtered.length !== 0;
    document.getElementById('tblStudentScores').hidden = filtered.length === 0;
    setText('pgStuInfo', `หน้า ${state.students.page} / ${totalPages}`);
    document.getElementById('pgStuPrev').disabled = state.students.page <= 1;
    document.getElementById('pgStuNext').disabled = state.students.page >= totalPages;
  }

  function bindStudentsEvents() {
    document.getElementById('searchStudents').addEventListener('input', window.Shared.debounce(applyStudentFilters, 300));
    document.getElementById('filterStudentClass').addEventListener('change', applyStudentFilters);
    document.getElementById('pgStuPrev').addEventListener('click', () => { state.students.page--; renderStudentsTable(); });
    document.getElementById('pgStuNext').addEventListener('click', () => { state.students.page++; renderStudentsTable(); });
    document.getElementById('btnExportStudents').addEventListener('click', () => {
      exportCsv('คะแนนชั่วโมงสะสมนักเรียน.csv', state.students.filtered.map(s => ({
        รหัสนักเรียน: s.student_code,
        ชื่อนามสกุล: s.full_name,
        ห้องเรียน: s.class_room,
        จำนวนกิจกรรม: s.count,
        คะแนนรวม: s.score,
        ชั่วโมงรวม: s.hours,
      })));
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

  // ------------------------------------------------------------- csv --
  function exportCsv(filename, rows) {
    if (!rows || rows.length === 0) {
      window.Shared.showToast('ไม่มีข้อมูลให้ export', 'warning');
      return;
    }
    const headers = Object.keys(rows[0]);
    const csvLines = [headers.join(',')];
    rows.forEach(row => {
      csvLines.push(headers.map(h => csvEscape(row[h])).join(','));
    });
    const blob = new Blob(['\uFEFF' + csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function csvEscape(val) {
    const str = val === null || val === undefined ? '' : String(val);
    if (/[",\n]/.test(str)) return '"' + str.replace(/"/g, '""') + '"';
    return str;
  }

  // ------------------------------------------------------------- helpers --
  function toggleLoading(section, tableId, skeletonId, done) {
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