(function () {
  'use strict';

  const sb = window.sb;
  const SESSION_KEY = 'sams_session';

  function saveSession(user, remember) {
    const json = JSON.stringify(user);
    if (remember) {
      localStorage.setItem(SESSION_KEY, json);
    } else {
      sessionStorage.setItem(SESSION_KEY, json);
    }
  }

  function readSession() {
    const raw = sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch (e) {
      return null;
    }
  }

  function clearSession() {
    sessionStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(SESSION_KEY);
  }

  async function getCurrentUser() {
    return readSession();
  }

  async function logout() {
    clearSession();
    window.location.href = 'index.html';
  }

  async function login(username, password) {
    const { data: user, error } = await sb
      .from('Users')
      .select('*')
      .eq('username', username)
      .eq('password', password)
      .maybeSingle();

    if (error) return { error: 'เกิดข้อผิดพลาดในการเข้าสู่ระบบ: ' + error.message };
    if (!user) return { error: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' };

    const session = {
      user_id: user.user_id,
      username: user.username,
      full_name: user.full_name,
      email: user.email,
      role: user.role,
      teacher_id: null,
      student_id: null,
    };

    if (user.role === 'teacher') {
      const { data: teacher } = await sb.from('Teachers').select('teacher_id').eq('teacher_id', user.user_id).maybeSingle();
      session.teacher_id = teacher ? teacher.teacher_id : user.user_id;
    }

    if (user.role === 'student') {
      const { data: student } = await sb.from('Students').select('student_id').eq('student_id', user.user_id).maybeSingle();
      session.student_id = student ? student.student_id : user.user_id;
    }

    return { session };
  }

  function applyRoleVisibility(role) {
    document.body.dataset.role = role;
    document.querySelectorAll('[data-role-only]').forEach(el => {
      el.hidden = el.dataset.roleOnly !== role;
    });
  }

  function bindLoginForm() {
    const form = document.getElementById('formLogin');
    if (!form) return;

    form.addEventListener('submit', async e => {
      e.preventDefault();
      const username = document.getElementById('fldUsername').value.trim();
      const password = document.getElementById('fldPassword').value;
      const remember = document.getElementById('fldRemember').checked;
      const btn = document.getElementById('btnLogin');
      const spinner = document.getElementById('loginSpinner');

      btn.disabled = true;
      spinner.hidden = false;

      const result = await login(username, password);

      btn.disabled = false;
      spinner.hidden = true;

      if (result.error) {
        window.Shared.showToast(result.error, 'error');
        return;
      }

      saveSession(result.session, remember);
      window.location.href = 'dashboard.html';
    });

    const toggleBtn = document.getElementById('btnTogglePassword');
    if (toggleBtn) {
      toggleBtn.classList.add('input-with-icon__toggle--hidden');
      toggleBtn.addEventListener('click', () => {
        const input = document.getElementById('fldPassword');
        const isHidden = input.type === 'password';
        input.type = isHidden ? 'text' : 'password';
        toggleBtn.classList.toggle('input-with-icon__toggle--hidden', !isHidden);
      });
    }
  }

  document.addEventListener('DOMContentLoaded', async () => {
    bindLoginForm();

    const session = readSession();
    if (session) {
      applyRoleVisibility(session.role);
      const roleLabelEl = document.getElementById('userRoleLabel');
      if (roleLabelEl) {
        roleLabelEl.textContent = { admin: 'ผู้ดูแลระบบ', teacher: 'ครู', student: 'นักเรียน' }[session.role] || session.role;
      }
    }
  });

  window.Auth = {
    getCurrentUser,
    logout,
    login,
  };
})();