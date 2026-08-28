(function () {
  'use strict';

  const sb = window.sb;

  const state = {
    currentUser: null,
    browse: { all: [], filtered: [], page: 1, pageSize: 10 },
    registrations: { all: [], filtered: [], page: 1, pageSize: 10 },
    history: { all: [], filtered: [], page: 1, pageSize: 10 },
    scores: { rows: [] },
    activityTypes: [],
    academicYears: [],
    pendingRegisterId: null,
    pendingCancelId: null,
  };

  document.addEventListener('DOMContentLoaded', init);

  async function init() {
    state.currentUser = await window.Auth.getCurrentUser();
    if (!state.currentUser || state.currentUser.role !== 'student') {
      window.location.href = 'index.html';
      return;
    }
    setText('userName', state.currentUser.full_name);

    bindTabEvents();
    bindBrowseEvents();
    bindRegistrationEvents();
    bindHistoryEvents();
    bindModalEvents();

    await loadLookups();
    await loadTopStats();
    await loadBrowse();
  }

  async function loadLookups() {
    const { data: types } = await sb.from('ActivityTypes').select('*').order('type_name');
    state.activityTypes = types || [];
    fillSelect('#filterBrowseType', state.activityTypes, 'type_id', 'type_name', true);

    const { data: years } = await sb.from('AcademicYears').select('*').order('year_name', { ascending: false });
    state.academicYears = years || [];
    fillSelect('#filterBrowseYear', state.academicYears, 'year_id', 'year_name', true);
    fillSelect('#filterHistoryYear', state.academicYears, 'year_id', 'year_name', true);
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

  async function loadTopStats() {
    const { data, error } = await sb
      .from('Participations')
      .select('status, score, hours')
      .eq('student_id', state.currentUser.student_id);

    if (error) {
      window.Shared.showToast('โหลดข้อมูลสรุปไม่สำเร็จ: ' + error.message, 'error');
      return;
    }

    const rows = data || [];
    setText('statActivitiesJoined', rows.filter(r => r.status === 'attended').length);
    setText('statPendingActivities', rows.filter(r => r.status === 'registered').length);
    setText('statTotalScore', rows.reduce((s, r) => s + (r.score || 0), 0));
    setText('statTotalHours', rows.reduce((s, r) => s + (r.hours || 0), 0));
  }

  function bindTabEvents() {
    document.querySelectorAll('#studentTabs .tab-btn').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });
  }

  function switchTab(tabName) {
    document.querySelectorAll('#studentTabs .tab-btn').forEach(b => {
      b.classList.toggle('tab-btn--active', b.dataset.tab === tabName);
    });
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('tab-panel--active'));
    document.getElementById('tab-' + tabName).classList.add('tab-panel--active');

    if (tabName === 'registrations') loadRegistrations();
    if (tabName === 'history') loadHistory();
    if (tabName === 'scores') loadScores();
  }

  async function loadBrowse() {
    toggleLoading('browse', true);
    const { data, error } = await sb
      .from('Activities')
      .select('*, ActivityTypes(type_name), AcademicYears(year_name), Participations(participation_id, student_id, status)')
      .order('start_datetime', { ascending: true });
    toggleLoading('browse', false);

    if (error) {
      window.Shared.showToast('โหลดรายการกิจกรรมไม่สำเร็จ: ' + error.message, 'error');
      return;
    }

    state.browse.all = data || [];
    applyBrowseFilters();
  }

  function myParticipation(activity) {
    return (activity.Participations || []).find(p => p.student_id === state.currentUser.student_id);
  }

  function applyBrowseFilters() {
    const q = getVal('searchBrowse').trim().toLowerCase();
    const typeFilter = getVal('filterBrowseType');
    const yearFilter = getVal('filterBrowseYear');

    state.browse.filtered = state.browse.all.filter(a => {
      const matchQ = !q || a.name.toLowerCase().includes(q);
      const matchType = !typeFilter || String(a.type_id) === typeFilter;
      const matchYear = !yearFilter || String(a.year_id) === yearFilter;
      return matchQ && matchType && matchYear;
    });
    state.browse.page = 1;
    renderBrowseTable();
  }

  function renderBrowseTable() {
    const { filtered, pageSize } = state.browse;
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    state.browse.page = Math.min(state.browse.page, totalPages);
    const start = (state.browse.page - 1) * pageSize;
    const pageItems = filtered.slice(start, start + pageSize);

    const tbody = document.getElementById('tblBrowseBody');
    tbody.innerHTML = pageItems.map(a => {
      const participation = myParticipation(a);
      const count = (a.Participations || []).length;
      const isFull = a.max_participants && count >= a.max_participants;
      let actionHtml = '';
      if (participation) {
        actionHtml = `<span class="text-muted">ลงทะเบียนแล้ว</span>`;
      } else if (isFull || a.status !== 'active') {
        actionHtml = `<button class="btn btn--ghost" disabled>ปิดรับสมัคร</button>`;
      } else {
        actionHtml = `<button class="btn btn--primary btn--sm" data-action="register" data-id="${a.activity_id}">ลงทะเบียน</button>`;
      }

      return `
        <tr>
          <td>${escapeHtml(a.name)}</td>
          <td>${escapeHtml(a.ActivityTypes ? a.ActivityTypes.type_name : '-')}</td>
          <td>${window.Shared.formatDateTime(a.start_datetime)}</td>
          <td>${escapeHtml(a.location || '-')}</td>
          <td>${count} / ${a.max_participants || '-'}</td>
          <td>${window.Shared.statusBadge(a.status)}</td>
          <td>${actionHtml}</td>
        </tr>
      `;
    }).join('');

    document.getElementById('browseEmpty').hidden = filtered.length !== 0;
    document.getElementById('tblBrowse').hidden = filtered.length === 0;
    setText('pgBrowseInfo', `หน้า ${state.browse.page} / ${totalPages}`);
    document.getElementById('pgBrowsePrev').disabled = state.browse.page <= 1;
    document.getElementById('pgBrowseNext').disabled = state.browse.page >= totalPages;

    tbody.querySelectorAll('[data-action="register"]').forEach(b =>
      b.addEventListener('click', () => openRegisterConfirm(Number(b.dataset.id))));
  }

  function bindBrowseEvents() {
    document.getElementById('searchBrowse').addEventListener('input', window.Shared.debounce(applyBrowseFilters, 300));
    document.getElementById('filterBrowseType').addEventListener('change', applyBrowseFilters);
    document.getElementById('filterBrowseYear').addEventListener('change', applyBrowseFilters);
    document.getElementById('pgBrowsePrev').addEventListener('click', () => { state.browse.page--; renderBrowseTable(); });
    document.getElementById('pgBrowseNext').addEventListener('click', () => { state.browse.page++; renderBrowseTable(); });
  }

  function openRegisterConfirm(activityId) {
    state.pendingRegisterId = activityId;
    document.getElementById('modalRegisterConfirm').hidden = false;
  }

  async function confirmRegister() {
    const activityId = state.pendingRegisterId;
    document.getElementById('modalRegisterConfirm').hidden = true;
    if (!activityId) return;

    const { error } = await sb.from('Participations').insert({
      student_id: state.currentUser.student_id,
      activity_id: activityId,
      register_date: new Date().toISOString(),
      status: 'registered',
    });

    if (error) {
      window.Shared.showToast('ลงทะเบียนไม่สำเร็จ: ' + error.message, 'error');
      return;
    }
    window.Shared.showToast('ลงทะเบียนสำเร็จ', 'success');
    await loadBrowse();
    await loadTopStats();
  }

  async function loadRegistrations() {
    toggleLoading('reg', true);
    const { data, error } = await sb
      .from('Participations')
      .select('participation_id, status, register_date, Activities(activity_id, name, start_datetime)')
      .eq('student_id', state.currentUser.student_id)
      .order('register_date', { ascending: false });
    toggleLoading('reg', false);

    if (error) {
      window.Shared.showToast('โหลดข้อมูลการลงทะเบียนไม่สำเร็จ: ' + error.message, 'error');
      return;
    }

    state.registrations.all = data || [];
    applyRegistrationFilters();
  }

  function applyRegistrationFilters() {
    const statusFilter = getVal('filterRegStatus');
    state.registrations.filtered = state.registrations.all.filter(r => !statusFilter || r.status === statusFilter);
    state.registrations.page = 1;
    renderRegistrationsTable();
  }

  function renderRegistrationsTable() {
    const { filtered, pageSize } = state.registrations;
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    state.registrations.page = Math.min(state.registrations.page, totalPages);
    const start = (state.registrations.page - 1) * pageSize;
    const pageItems = filtered.slice(start, start + pageSize);

    const tbody = document.getElementById('tblRegistrationsBody');
    tbody.innerHTML = pageItems.map(r => `
      <tr>
        <td>${escapeHtml(r.Activities ? r.Activities.name : '-')}</td>
        <td>${window.Shared.formatDate(r.register_date)}</td>
        <td>${r.Activities ? window.Shared.formatDateTime(r.Activities.start_datetime) : '-'}</td>
        <td>${window.Shared.statusBadge(r.status)}</td>
        <td>${r.status === 'registered'
          ? `<button class="btn btn--ghost btn--sm" data-action="cancel" data-id="${r.participation_id}">ยกเลิก</button>`
          : '-'}</td>
      </tr>
    `).join('');

    document.getElementById('regEmpty').hidden = filtered.length !== 0;
    document.getElementById('tblRegistrations').hidden = filtered.length === 0;
    setText('pgRegInfo', `หน้า ${state.registrations.page} / ${totalPages}`);
    document.getElementById('pgRegPrev').disabled = state.registrations.page <= 1;
    document.getElementById('pgRegNext').disabled = state.registrations.page >= totalPages;

    tbody.querySelectorAll('[data-action="cancel"]').forEach(b =>
      b.addEventListener('click', () => openCancelConfirm(Number(b.dataset.id))));
  }

  function bindRegistrationEvents() {
    document.getElementById('filterRegStatus').addEventListener('change', applyRegistrationFilters);
    document.getElementById('pgRegPrev').addEventListener('click', () => { state.registrations.page--; renderRegistrationsTable(); });
    document.getElementById('pgRegNext').addEventListener('click', () => { state.registrations.page++; renderRegistrationsTable(); });
  }

  function openCancelConfirm(participationId) {
    state.pendingCancelId = participationId;
    document.getElementById('modalCancelConfirm').hidden = false;
  }

  async function confirmCancel() {
    const id = state.pendingCancelId;
    document.getElementById('modalCancelConfirm').hidden = true;
    if (!id) return;

    const { error } = await sb.from('Participations').update({ status: 'cancelled' }).eq('participation_id', id);
    if (error) {
      window.Shared.showToast('ยกเลิกไม่สำเร็จ: ' + error.message, 'error');
      return;
    }
    window.Shared.showToast('ยกเลิกการลงทะเบียนสำเร็จ', 'success');
    await loadRegistrations();
    await loadBrowse();
    await loadTopStats();
  }

  async function loadHistory() {
    toggleLoading('history', true);
    const { data, error } = await sb
      .from('Participations')
      .select('check_in_time, score, hours, Activities(name, year_id, AcademicYears(year_name), ActivityTypes(type_name))')
      .eq('student_id', state.currentUser.student_id)
      .eq('status', 'attended')
      .order('check_in_time', { ascending: false });
    toggleLoading('history', false);

    if (error) {
      window.Shared.showToast('โหลดประวัติไม่สำเร็จ: ' + error.message, 'error');
      return;
    }

    state.history.all = data || [];
    applyHistoryFilters();
  }

  function applyHistoryFilters() {
    const yearFilter = getVal('filterHistoryYear');
    state.history.filtered = state.history.all.filter(h =>
      !yearFilter || (h.Activities && String(h.Activities.year_id) === yearFilter));
    state.history.page = 1;
    renderHistoryTable();
  }

  function renderHistoryTable() {
    const { filtered, pageSize } = state.history;
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    state.history.page = Math.min(state.history.page, totalPages);
    const start = (state.history.page - 1) * pageSize;
    const pageItems = filtered.slice(start, start + pageSize);

    const tbody = document.getElementById('tblHistoryBody');
    tbody.innerHTML = pageItems.map(h => `
      <tr>
        <td>${escapeHtml(h.Activities ? h.Activities.name : '-')}</td>
        <td>${escapeHtml(h.Activities && h.Activities.ActivityTypes ? h.Activities.ActivityTypes.type_name : '-')}</td>
        <td>${escapeHtml(h.Activities && h.Activities.AcademicYears ? h.Activities.AcademicYears.year_name : '-')}</td>
        <td>${window.Shared.formatDateTime(h.check_in_time)}</td>
        <td>${h.score != null ? h.score : '-'}</td>
        <td>${h.hours != null ? h.hours : '-'}</td>
      </tr>
    `).join('');

    document.getElementById('historyEmpty').hidden = filtered.length !== 0;
    document.getElementById('tblHistory').hidden = filtered.length === 0;
    setText('pgHistInfo', `หน้า ${state.history.page} / ${totalPages}`);
    document.getElementById('pgHistPrev').disabled = state.history.page <= 1;
    document.getElementById('pgHistNext').disabled = state.history.page >= totalPages;
  }

  function bindHistoryEvents() {
    document.getElementById('filterHistoryYear').addEventListener('change', applyHistoryFilters);
    document.getElementById('pgHistPrev').addEventListener('click', () => { state.history.page--; renderHistoryTable(); });
    document.getElementById('pgHistNext').addEventListener('click', () => { state.history.page++; renderHistoryTable(); });
  }

  async function loadScores() {
    document.getElementById('scoresSkeleton').hidden = false;
    document.getElementById('tblScores').hidden = true;

    const { data, error } = await sb
      .from('Participations')
      .select('score, hours, Activities(year_id, AcademicYears(year_name))')
      .eq('student_id', state.currentUser.student_id)
      .eq('status', 'attended');

    document.getElementById('scoresSkeleton').hidden = true;
    document.getElementById('tblScores').hidden = false;

    if (error) {
      window.Shared.showToast('โหลดคะแนน/ชั่วโมงสะสมไม่สำเร็จ: ' + error.message, 'error');
      return;
    }

    const byYear = {};
    (data || []).forEach(row => {
      const yearName = row.Activities && row.Activities.AcademicYears ? row.Activities.AcademicYears.year_name : 'ไม่ระบุ';
      if (!byYear[yearName]) byYear[yearName] = { count: 0, score: 0, hours: 0 };
      byYear[yearName].count += 1;
      byYear[yearName].score += row.score || 0;
      byYear[yearName].hours += row.hours || 0;
    });

    state.scores.rows = Object.keys(byYear).map(year => ({ year, ...byYear[year] }));
    renderScoresTable();
    drawScoresChart();
  }

  function renderScoresTable() {
    const rows = state.scores.rows;
    const tbody = document.getElementById('tblScoresBody');
    tbody.innerHTML = rows.map(r => `
      <tr>
        <td>${escapeHtml(r.year)}</td>
        <td>${r.count}</td>
        <td>${r.score}</td>
        <td>${r.hours}</td>
      </tr>
    `).join('');
    document.getElementById('scoresEmpty').hidden = rows.length !== 0;
    document.getElementById('tblScores').hidden = rows.length === 0;
  }

  function drawScoresChart() {
    const canvas = document.getElementById('chartScoresByYear');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const rows = state.scores.rows;
    const width = canvas.width = canvas.clientWidth || 600;
    const height = canvas.height = 260;
    ctx.clearRect(0, 0, width, height);
    if (rows.length === 0) return;

    const maxHours = Math.max(...rows.map(r => r.hours), 1);
    const barWidth = width / (rows.length * 2);
    const bottom = height - 30;

    rows.forEach((r, i) => {
      const barHeight = (r.hours / maxHours) * (height - 60);
      const x = barWidth * (i * 2 + 0.5);
      ctx.fillStyle = '#2563eb';
      ctx.fillRect(x, bottom - barHeight, barWidth, barHeight);
      ctx.fillStyle = '#1f2937';
      ctx.font = '12px Kanit, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(r.year, x + barWidth / 2, bottom + 16);
      ctx.fillText(String(r.hours), x + barWidth / 2, bottom - barHeight - 6);
    });
  }

  function bindModalEvents() {
    document.getElementById('btnRegisterOk').addEventListener('click', confirmRegister);
    document.getElementById('btnRegisterCancel').addEventListener('click', () => {
      document.getElementById('modalRegisterConfirm').hidden = true;
    });
    document.getElementById('btnCancelRegOk').addEventListener('click', confirmCancel);
    document.getElementById('btnCancelRegCancel').addEventListener('click', () => {
      document.getElementById('modalCancelConfirm').hidden = true;
    });
  }

  function toggleLoading(section, isLoading) {
    const map = {
      browse: ['tblBrowse', 'browseSkeleton'],
      reg: ['tblRegistrations', 'regSkeleton'],
      history: ['tblHistory', 'historySkeleton'],
    };
    const [tableId, skeletonId] = map[section];
    document.getElementById(tableId).hidden = isLoading;
    document.getElementById(skeletonId).hidden = !isLoading;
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