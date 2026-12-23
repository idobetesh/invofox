// Shared shell. The embedded generator uses the parent window's navigation.
(() => {
  if (window.self !== window.top) {
    document.body.classList.add('embedded-admin');
    return;
  }

  const pages = [
    ['Workspace', 'Overview', 'overview', 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'],
    ['Workspace', 'Alerts', 'alerts', 'M18 8a6 6 0 0 0-12 0c0 6-3 7-3 9h18c0-2-3-3-3-9M10 21h4'],
    [
      'Business',
      'Customers',
      'customers',
      'M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2 M12 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M16 3a4 4 0 0 1 0 8 M18 14q4 1 4 7',
    ],
    [
      'Business',
      'Invoices',
      'invoice-jobs',
      'M5 3l2 1 3-1 2 1 2-1 3 1 2-1v18l-2-1-3 1-2-1-2 1-3-1-2 1z M9 9h6M9 13h6M9 17h3',
    ],
    ['Business', 'Documents', 'receipts', 'M14 2H5v20h14V7z M14 2v6h5M9 12h6M9 16h5'],
    ['Business', 'Reports', 'reports', 'M3 3v18h18M8 16v-5m5 5V6m5 10V9'],
    [
      'Operations',
      'Notifications',
      'notifications',
      'M22 2 2 10l8 4 4 8zM10 14 22 2',
      '/notifications.html',
    ],
    ['Operations', 'Invite Codes', 'invites', 'M14 10a6 6 0 1 0-2-4L3 15v6h5v-3h3v-3zM17 6h.1'],
    ['Operations', 'Feature Flags', 'flags', 'M5 22V3q4-2 8 0t7 0v11q-4 2-8 0t-7 0', '/flags.html'],
    [
      'Developer tools',
      'OCR Playground',
      'ocr',
      'M3 8V3h5m8 0h5v5m0 8v5h-5M8 21H3v-5M6 12h12M9 8h6M9 16h6',
      '/ocr.html',
    ],
    [
      'Developer tools',
      'Firestore',
      'firestore',
      'M3 6a9 3 0 1 0 18 0 9 3 0 1 0-18 0v12a9 3 0 0 0 18 0V6M3 12a9 3 0 0 0 18 0',
    ],
    [
      'Developer tools',
      'Cloud Storage',
      'storage',
      'M6 18a5 5 0 0 1 0-10 7 7 0 0 1 13 2 4 4 0 0 1 0 8z',
    ],
  ].map(([group, label, id, path, url]) => ({
    group,
    label,
    id,
    path,
    url: url || '/#' + ({ receipts: 'documents', 'invoice-jobs': 'invoices' }[id] || id),
  }));
  const icon = (path) => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${path}"/></svg>`;
  const stack = icon('M12 2 2 7l10 5 10-5z M2 12l10 5 10-5 M2 17l10 5 10-5');
  const search = icon('M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6');
  const links = pages
    .map((p, n) => {
      const heading =
        n && pages[n - 1].group !== p.group ? `<div class="nav-group">${p.group}</div>` : '';
      return (
        heading +
        `<a class="tab-button" data-tab="${p.id}" href="${p.url}" title="${p.label}" aria-label="${p.label}">${icon(p.path)}<span>${p.label}</span></a>`
      );
    })
    .join('');
  document.body.classList.add('admin-shell');
  document.body.insertAdjacentHTML(
    'afterbegin',
    `
    <aside id="admin-sidebar" class="admin-sidebar">
      <a class="admin-brand" href="/#overview" aria-label="Invofox overview">${stack}<span>Invofox</span><small>Admin</small></a>
      <nav class="admin-nav" aria-label="Admin pages">${links}</nav>
      <div class="admin-profile"><b>IF</b><span>Invofox Admin<small>Local console</small></span></div>
    </aside>
    <button class="drawer-shade" aria-label="Close menu" tabindex="-1"></button>
    <header class="admin-bar">
      <button id="nav-toggle" aria-label="Toggle navigation" aria-controls="admin-sidebar">${icon('M3 4h18v16H3zM9 4v16')}</button>
      <span id="nav-section"></span><strong id="nav-page"></strong>
      <button id="open-search" aria-label="Search Invofox">${search}<span>Search Invofox…</span><kbd>⌘ K</kbd></button>
      <span class="live-warning" title="Local admin actions can modify production data">Live data</span>
      <div id="theme-slot"></div>
    </header>
    <dialog id="page-search" aria-label="Search Invofox">
      <form method="dialog">${search}<input type="search" aria-label="Search pages" placeholder="Find a page…" autocomplete="off"><button aria-label="Close search">Esc</button></form>
      <nav aria-label="Search results"></nav>
    </dialog>`
  );

  const get = (id) => document.getElementById(id);
  const nav = get('admin-sidebar');
  const toggle = get('nav-toggle');
  const mobile = matchMedia('(max-width: 850px)');
  const body = document.body;
  const dialog = get('page-search');
  const input = dialog.querySelector('input');
  const results = dialog.querySelector('nav');
  const mainPage = !!get('receipts-tab');
  if (mainPage) {
    // Keep same-document navigation even when opened via /index.html.
    for (const link of nav.querySelectorAll('a[href^="/#"]')) link.href = link.hash;
  }
  function markCurrent() {
    const current =
      pages.find((p) =>
        mainPage
          ? p.url.startsWith('/#') &&
            (p.url === '/' + location.hash || '#' + p.id === location.hash)
          : p.url === location.pathname
      ) || pages.find((p) => p.id === 'receipts');
    get('nav-section').textContent = current.group;
    get('nav-page').textContent = current.label;
    document.title = current.label + ' · Invofox Admin';
    for (const link of nav.querySelectorAll('[data-tab]')) {
      if (link.dataset.tab === current.id) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
  }
  markCurrent();
  window.addEventListener('hashchange', markCurrent);

  function syncMenu(open = false) {
    const collapsed = !mobile.matches && localStorage.getItem('invofox-sidebar') === 'compact';
    body.classList.toggle('compact-nav', collapsed);
    body.classList.toggle('menu-open', mobile.matches && open);
    nav.inert = mobile.matches && !open;
    toggle.setAttribute('aria-expanded', String(mobile.matches ? open : !collapsed));
    if (mobile.matches && open) nav.querySelector('[aria-current]')?.focus();
  }
  syncMenu();
  mobile.addEventListener('change', () => syncMenu());
  toggle.onclick = () => {
    if (!mobile.matches)
      localStorage.setItem(
        'invofox-sidebar',
        body.classList.contains('compact-nav') ? 'full' : 'compact'
      );
    syncMenu(!body.classList.contains('menu-open'));
  };
  document.querySelector('.drawer-shade').onclick = () => {
    syncMenu();
    toggle.focus();
  };
  nav.onclick = (e) => {
    if (e.target.closest('a') && mobile.matches) {
      syncMenu();
      toggle.focus();
    }
  };

  if (mainPage) {
    input.placeholder = 'Find a page, business or loaded invoice…';
    input.setAttribute('aria-label', input.placeholder);
  }
  function filter() {
    const term = input.value.trim().toLowerCase();
    results.replaceChildren();
    for (const page of pages) {
      if (
        ![page.label, page.group, page.id, page.id === 'ocr' ? 'OCR Test' : '']
          .join(' ')
          .toLowerCase()
          .includes(term)
      )
        continue;
      const a = document.createElement('a');
      a.href = mainPage && page.url.startsWith('/#') ? page.url.slice(1) : page.url;
      a.innerHTML = icon(page.path) + page.label + '<small>' + page.group + '</small>';
      a.onclick = () => dialog.close();
      results.append(a);
    }
    if (term && mainPage) {
      // The workspace provides matches from memory only, never from a live query.
      document.dispatchEvent(
        new CustomEvent('admin:search', {
          detail: {
            term,
            add(label, context, select) {
              const a = document.createElement('a');
              a.href = '#invoices';
              a.textContent = label;
              const small = document.createElement('small');
              small.textContent = context;
              a.append(small);
              a.onclick = () => {
                dialog.close();
                select();
              };
              results.append(a);
            },
          },
        })
      );
    }
    if (!results.children.length) results.textContent = 'No matches';
  }
  function openSearch() {
    syncMenu();
    input.value = '';
    filter();
    if (!dialog.open) dialog.showModal();
    input.focus();
  }
  get('open-search').onclick = openSearch;
  dialog.onclose = () => {
    input.value = '';
    results.replaceChildren();
  };
  input.oninput = filter;
  dialog.onkeydown = (e) => {
    const list = [...results.children];
    if (e.key === 'Enter' && e.target === input) {
      e.preventDefault();
      list[0]?.click();
    }
    if (['ArrowDown', 'ArrowUp'].includes(e.key) && list.length) {
      e.preventDefault();
      const index = list.indexOf(document.activeElement);
      list[
        e.key === 'ArrowDown' ? (index + 1) % list.length : index <= 0 ? list.length - 1 : index - 1
      ].focus();
    }
  };
  function shortcuts(e) {
    if (document.querySelector('.modal.show, .ff-overlay.open, .link-modal-backdrop.show')) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openSearch();
    }
    if (e.key === 'Escape' && body.classList.contains('menu-open')) {
      syncMenu();
      toggle.focus();
    }
  }
  document.addEventListener('keydown', shortcuts);
  const generator = document.querySelector('#receipts-tab iframe');
  const bindFrame = () => generator.contentDocument?.addEventListener('keydown', shortcuts);
  if (generator) {
    generator.addEventListener('load', bindFrame);
    bindFrame();
  }
})();
