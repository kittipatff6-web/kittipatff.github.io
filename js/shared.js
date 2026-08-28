(function () {
  'use strict';

  function showToast(message, type, duration) {
    type = type || 'info';
    duration = duration || 3500;
    const container = document.getElementById('toastContainer');
    if (!container) return;

    const icons = {
      success: 'https://cdn-icons-png.flaticon.com/512/190/190411.png',
      error: 'https://cdn-icons-png.flaticon.com/512/564/564619.png',
      warning: 'https://cdn-icons-png.flaticon.com/512/1828/1828843.png',
      info: 'https://cdn-icons-png.flaticon.com/512/1827/1827344.png',
    };

    const toast = document.createElement('div');
    toast.className = 'toast toast--' + type;
    toast.innerHTML = `
      <img src="${icons[type] || icons.info}" alt="">
      <span class="toast__message"></span>
      <button class="toast__close" aria-label="ปิด">&times;</button>
    `;
    toast.querySelector('.toast__message').textContent = message;

    const remove = () => toast.remove();
    toast.querySelector('.toast__close').addEventListener('click', remove);
    container.appendChild(toast);
    setTimeout(remove, duration);
  }

  function showConfirm(message, onConfirm, options) {
    options = options || {};
    let modal = document.getElementById('modalConfirm');

    if (!modal) {
      modal = document.createElement('div');
      modal.className = 'modal-overlay';
      modal.id = 'modalConfirm';
      modal.hidden = true;
      modal.innerHTML = `
        <div class="modal modal--sm">
          <div class="modal__body modal__body--center">
            <img src="https://cdn-icons-png.flaticon.com/512/564/564619.png" class="modal__confirm-icon" alt="">
            <p id="confirmMessage"></p>
            <div class="modal__footer modal__footer--center">
              <button class="btn btn--ghost" id="btnConfirmCancel">ยกเลิก</button>
              <button class="btn btn--danger" id="btnConfirmOk">ยืนยัน</button>
            </div>
          </div>
        </div>
      `;
      document.body.appendChild(modal);
    }

    document.getElementById('confirmMessage').textContent = message;

    const btnOk = document.getElementById('btnConfirmOk');
    const btnCancel = document.getElementById('btnConfirmCancel');
    const newBtnOk = btnOk.cloneNode(true);
    const newBtnCancel = btnCancel.cloneNode(true);
    btnOk.replaceWith(newBtnOk);
    btnCancel.replaceWith(newBtnCancel);

    newBtnOk.textContent = options.confirmLabel || 'ยืนยัน';
    newBtnCancel.textContent = options.cancelLabel || 'ยกเลิก';

    newBtnOk.addEventListener('click', () => {
      modal.hidden = true;
      if (typeof onConfirm === 'function') onConfirm();
    });
    newBtnCancel.addEventListener('click', () => {
      modal.hidden = true;
    });

    modal.hidden = false;
  }

  function formatDate(iso) {
    if (!iso) return '-';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '-';
    return d.toLocaleDateString('th-TH', { year: 'numeric', month: '2-digit', day: '2-digit' });
  }

  function formatDateTime(iso) {
    if (!iso) return '-';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '-';
    const datePart = d.toLocaleDateString('th-TH', { year: 'numeric', month: '2-digit', day: '2-digit' });
    const timePart = d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
    return `${datePart} ${timePart}`;
  }

  function statusBadge(status) {
    const map = {
      active: { label: 'Active', cls: 'badge--green' },
      registered: { label: 'Pending', cls: 'badge--yellow' },
      pending: { label: 'Pending', cls: 'badge--yellow' },
      attended: { label: 'Completed', cls: 'badge--blue' },
      completed: { label: 'Completed', cls: 'badge--blue' },
      cancelled: { label: 'Cancelled', cls: 'badge--red' },
    };
    const item = map[status] || { label: status || '-', cls: 'badge--gray' };
    return `<span class="badge ${item.cls}">${item.label}</span>`;
  }

  function debounce(fn, delay) {
    let timer = null;
    return function (...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), delay);
    };
  }

  function bindSidebarToggle() {
    const toggleBtn = document.getElementById('btnMenuToggle');
    const sidebar = document.getElementById('sidebar');
    const backdrop = document.getElementById('sidebarBackdrop');
    if (!toggleBtn || !sidebar || !backdrop) return;

    const close = () => {
      sidebar.classList.remove('sidebar--open');
      backdrop.classList.remove('sidebar-backdrop--visible');
    };

    toggleBtn.addEventListener('click', () => {
      sidebar.classList.toggle('sidebar--open');
      backdrop.classList.toggle('sidebar-backdrop--visible');
    });
    backdrop.addEventListener('click', close);
  }

  function bindLogoutButton() {
    const btn = document.getElementById('btnLogout');
    if (!btn) return;
    btn.addEventListener('click', () => {
      showConfirm('ต้องการออกจากระบบใช่หรือไม่?', () => {
        if (window.Auth && typeof window.Auth.logout === 'function') {
          window.Auth.logout();
        }
      });
    });
  }

  document.addEventListener('DOMContentLoaded', bindSidebarToggle);
  document.addEventListener('DOMContentLoaded', bindLogoutButton);

  window.Shared = {
    showToast,
    showConfirm,
    formatDate,
    formatDateTime,
    statusBadge,
    debounce,
  };
})();