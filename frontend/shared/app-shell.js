window.ShieldShell = (() => {
  const navigation = [
    ['dashboard', 'Overview', 'features/insurance-management/dashboard.html'],
    ['claims', 'Claims centre', 'features/insurance-management/claims.html'],
    ['profile', 'Business profile', 'business-profile.html'],
    ['risk-assessment', 'Risk & BCP assessment', 'features/risk-assessment/index.html'],
    ['risk-xray', 'AI Risk X-Ray', 'features/risk-xray/index.html'],
    ['insurance-options', 'Insurance options', 'features/insurance-options/index.html'],
    ['policies', 'My policies & gaps', 'features/policies-gaps/policies.html'],
    ['reviews', 'Reviews & alerts', 'features/reviews-alerts/index.html']
  ];

  function render(root, page, organisation) {
    const shell = document.querySelector('[data-app-shell]');
    if (!shell) return;

    const active = navigation.find(([id]) => id === page);
    const link = ([id, label, url]) =>
      `<a href="${root}${url}"${id === page ? ' aria-current="page"' : ''}>${label}</a>`;
    shell.innerHTML = `
      <aside class="sidebar" id="workspace-nav" aria-label="Workspace navigation">
        <a class="brand" href="${root}index.html"><span class="brand-mark" aria-hidden="true">S</span> SME Shield AI</a>
        <nav aria-label="Workspace">
          ${navigation.map(link).join('')}
        </nav>
        <a class="sidebar-footer" href="${root}index.html">Back to home</a>
      </aside>
      <header class="topbar">
        <button type="button" class="nav-toggle secondary" aria-expanded="false" aria-controls="workspace-nav">Menu</button>
        <span class="topbar-title">${active?.[1] ?? 'Workspace'}</span>
        <span class="organisation" data-organisation></span>
        <a class="topbar-alerts" href="${root}features/reviews-alerts/index.html">Alerts</a>
      </header>`;

    shell.querySelector('[data-organisation]').textContent = organisation;
    const menu = shell.querySelector('.nav-toggle');
    const closeMenu = () => {
      shell.classList.remove('nav-open');
      menu.setAttribute('aria-expanded', 'false');
    };
    menu.addEventListener('click', () => {
      const open = shell.classList.toggle('nav-open');
      menu.setAttribute('aria-expanded', String(open));
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && shell.classList.contains('nav-open')) {
        closeMenu();
        menu.focus();
      }
    });
    document.querySelector('main').addEventListener('click', closeMenu);
  }

  return { render };
})();
