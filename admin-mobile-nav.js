// admin-mobile-nav.js — the phone version of the admin tabs.
// On small screens the long row of tabs is hidden (see styles.css "ADMIN — PHONE MENU") and
// replaced by one "Section: … ☰ Menu" button. Tapping it opens a panel from the bottom
// with every section in groups. It reuses the normal tabs, so switching works the same way
// and the red number badges (new orders, trip requests…) are copied from them.
(function () {
  const GROUPS = [
    ['Daily work', ['panel-orders', 'panel-bookings', 'panel-requests', 'panel-inquiries']],
    ['Shop & content', ['panel-shop', 'panel-tours', 'panel-magazine', 'panel-home', 'panel-things', 'panel-about']],
    ['People', ['panel-users', 'panel-merchants', 'panel-email']],
    ['Settings', ['panel-settings', 'panel-payment', 'panel-backup']]
  ];

  function init() {
    const tabsBar = document.getElementById('adminTabs');
    if (!tabsBar || document.getElementById('adminPicker')) return;
    const tabs = () => [...tabsBar.querySelectorAll('.admin-tab')];
    const tabFor = (id) => tabsBar.querySelector(`.admin-tab[data-panel="${id}"]`);
    const label = (t) => t ? [...t.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim() : '';
    const badgeOf = (t) => { const b = t && t.querySelector('.tab-badge'); return b && b.style.display !== 'none' ? b.textContent.trim() : ''; };

    // The button that replaces the tabs on phones
    const picker = document.createElement('button');
    picker.type = 'button';
    picker.id = 'adminPicker';
    picker.className = 'admin-picker';
    picker.setAttribute('aria-haspopup', 'dialog');
    picker.innerHTML = '<span class="ap-current"><small>Section</small><strong></strong></span>'
      + '<span class="ap-open"><span class="ap-dot" hidden></span>☰ Menu <span aria-hidden="true">▾</span></span>';
    tabsBar.after(picker);

    // The panel that slides up from the bottom
    const sheet = document.createElement('div');
    sheet.className = 'admin-sheet';
    sheet.hidden = true;
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-label', 'Admin sections');
    document.body.appendChild(sheet);

    function updatePicker() {
      const active = tabsBar.querySelector('.admin-tab.active') || tabs()[0];
      picker.querySelector('strong').textContent = label(active);
      // A red dot with the total of all badges, so new work is visible without opening the menu
      const total = tabs().reduce((n, t) => n + (parseInt(badgeOf(t), 10) || 0), 0);
      const dot = picker.querySelector('.ap-dot');
      dot.hidden = !total;
      dot.textContent = total > 99 ? '99+' : String(total);
    }

    function item(id, wide) {
      const t = tabFor(id);
      if (!t) return '';
      const b = badgeOf(t);
      return `<button type="button" class="as-item${t.classList.contains('active') ? ' on' : ''}${wide ? ' wide' : ''}" data-panel="${id}">`
        + `<span>${esc(label(t))}</span>${b ? `<span class="as-badge">${esc(b)}</span>` : ''}</button>`;
    }

    function openSheet() {
      let html = '<div class="as-inner"><div class="as-grab" aria-hidden="true"></div>'
        + `<div class="as-grid">${item('panel-overview', true)}</div>`;
      const listed = new Set(['panel-overview']);
      for (const [name, ids] of GROUPS) {
        ids.forEach(id => listed.add(id));
        html += `<h4>${esc(name)}</h4><div class="as-grid">${ids.map(id => item(id)).join('')}</div>`;
      }
      // Any tab added later that isn't in a group still shows up, under "More"
      const rest = tabs().map(t => t.dataset.panel).filter(id => !listed.has(id));
      if (rest.length) html += `<h4>More</h4><div class="as-grid">${rest.map(id => item(id)).join('')}</div>`;
      sheet.innerHTML = html + '</div>';
      sheet.hidden = false;
      document.body.classList.add('admin-sheet-open');
      requestAnimationFrame(() => sheet.classList.add('show'));
      const on = sheet.querySelector('.as-item.on') || sheet.querySelector('.as-item');
      if (on) on.focus();
    }

    function closeSheet() {
      sheet.classList.remove('show');
      document.body.classList.remove('admin-sheet-open');
      setTimeout(() => { sheet.hidden = true; }, 200);
      picker.focus();
    }

    picker.addEventListener('click', openSheet);
    sheet.addEventListener('click', (e) => {
      const btn = e.target.closest('.as-item');
      if (btn) {
        const t = tabFor(btn.dataset.panel);
        if (t) t.click();               // same as tapping the normal tab
        closeSheet();
        // Bring the Menu button back into view, just below the site's sticky top bar
        const head = document.querySelector('header');
        const top = picker.getBoundingClientRect().top + window.scrollY - (head ? head.offsetHeight : 0) - 10;
        if (window.scrollY > top) window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
        return;
      }
      if (!e.target.closest('.as-inner')) closeSheet(); // tapped the dark area
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheet.hidden) closeSheet(); });

    // Keep the button in step when a tab changes or a badge number updates
    new MutationObserver(updatePicker).observe(tabsBar, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'style'] });
    updatePicker();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
