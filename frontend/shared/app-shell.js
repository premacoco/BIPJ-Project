window.ShieldShell = (() => {
  const overviewPath = 'features/insurance-management/dashboard.html';
  const navigation = [
    ['dashboard', 'Overview', overviewPath],
    ['risk-assessment', 'Risk & BCP assessment', 'features/risk-assessment/index.html'],
    ['risk-xray', 'AI Risk X-Ray', 'features/risk-xray/index.html'],
    ['insurance-options', 'Insurance options', 'features/insurance-options/index.html'],
    ['policies', 'My policies & gaps', 'features/policies-gaps/policies.html'],
    ['claims', 'Claims centre', 'features/insurance-management/claims.html'],
    ['reviews', 'Review & Renewal', 'features/review-renewal/index.html']
  ];

  function accountPath(path) {
    const prefix = window.location.pathname.match(/^\/account\/as\/[a-f0-9-]{36}(?=\/)/)?.[0] ?? '';
    return prefix + path;
  }

  function render(root, page, organisation, notificationOptions) {
    const shell = document.querySelector('[data-app-shell]');
    if (!shell) return;

    const active = navigation.find(([id]) => id === page);
    const home = root + overviewPath;
    const link = ([id, label, url]) =>
      `<a href="${root}${url}"${id === page ? ' aria-current="page"' : ''}>${label}</a>`;
    shell.innerHTML = `
      <aside class="sidebar" id="workspace-nav" aria-label="Workspace navigation">
        <a class="brand" href="${home}"><span class="brand-mark" aria-hidden="true">S</span> SME Shield AI</a>
        <nav aria-label="Workspace">
          ${navigation.map(link).join('')}
        </nav>
        <div class="sidebar-session" data-sme-session hidden>
          <a class="sidebar-profile-link" href="${accountPath('/account/profile')}"${page === 'profile' ? ' aria-current="page"' : ''}>Account<span data-account-name hidden></span></a>
          <button type="button" class="secondary" data-sme-logout>Log out</button>
          <p data-sme-session-feedback role="status"></p>
        </div>
      </aside>
      <header class="topbar">
        <button type="button" class="nav-toggle secondary" aria-expanded="false" aria-controls="workspace-nav">Menu</button>
        <span class="topbar-title">${active?.[1] ?? (page === 'profile' ? 'Business profile' : 'Workspace')}</span>
        <span class="organisation" data-organisation></span>
        <details class="topbar-cart" data-bundle-cart>
          <summary aria-label="Bundle cart">
            <svg class="cart-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="9" cy="20" r="1.5"></circle>
              <circle cx="18" cy="20" r="1.5"></circle>
              <path d="M2.5 4h2.8l2.2 10.5a2 2 0 0 0 2 1.5h7.8a2 2 0 0 0 1.9-1.4L21 7H6.1"></path>
            </svg>
            <span class="cart-label">Cart</span>
            <span class="badge" data-cart-count aria-live="polite" hidden></span>
          </summary>
          <section class="panel" aria-labelledby="sme-cart-heading">
            <div class="section-row">
              <h2 id="sme-cart-heading">Bundle cart</h2>
              <span class="badge neutral" data-cart-total></span>
            </div>
            <div data-cart-items></div>
            <div class="cart-actions">
              <button type="button" data-cart-checkout disabled aria-disabled="true">Proceed to checkout</button>
              <a class="button secondary" href="${root}features/insurance-options/index.html">Browse options</a>
            </div>
          </section>
        </details>
        <details class="topbar-notifications" data-sme-notifications>
          <summary><span aria-hidden="true">🔔</span><span class="notification-label">Notifications</span><span class="badge" data-ticket-count aria-live="polite" hidden></span></summary>
          <section class="panel" aria-labelledby="sme-notification-heading">
            <h2 id="sme-notification-heading">Notifications</h2>
            <div data-ticket-notifications></div>
            <a href="${root}features/review-renewal/index.html">Review &amp; Renewal</a>
          </section>
        </details>
      </header>
      <div class="toast-region" data-toast-region aria-live="polite" aria-atomic="true"></div>`;

    shell.querySelector('[data-organisation]').textContent = organisation;
    bindNavigation(shell);
    bindSmeSession(shell);
    const cartMenu = shell.querySelector('[data-bundle-cart]');
    return {
      updateTickets: bindTicketNotifications(shell.querySelector('[data-sme-notifications]'), root, notificationOptions),
      updateCart: bindBundleCart(cartMenu, root, notificationOptions),
      showToast: bindToasts(shell, cartMenu)
    };
  }

  async function bindSmeSession(shell) {
    if (!accountPath('')) return;
    let account;
    try {
      const response = await fetch(accountPath('/api/auth/session'));
      if (!response.ok) return;
      account = await response.json();
      if (account.role !== 'sme') return;
    } catch {
      return;
    }

    const session = shell.querySelector('[data-sme-session]');
    const name = session.querySelector('[data-account-name]');
    if (account.displayName) {
      name.textContent = account.displayName;
      name.hidden = false;
    }
    const logout = session.querySelector('[data-sme-logout]');
    const feedback = session.querySelector('[data-sme-session-feedback]');
    session.hidden = false;
    logout.addEventListener('click', async () => {
      logout.disabled = true;
      feedback.textContent = '';
      delete feedback.dataset.tone;
      feedback.setAttribute('role', 'status');
      try {
        const response = await fetch(accountPath('/api/auth/logout'), { method: 'POST' });
        if (!response.ok) throw new Error('Logout failed.');
        window.location.assign('/login.html');
      } catch {
        feedback.textContent = 'Could not log out. Try again.';
        feedback.dataset.tone = 'error';
        feedback.setAttribute('role', 'alert');
        logout.disabled = false;
      }
    });
  }

  function bindNotificationMenu(menu) {
    document.addEventListener('click', event => {
      if (!menu.contains(event.target)) menu.open = false;
    });
    menu.addEventListener('keydown', event => {
      if (event.key === 'Escape' && menu.open) {
        menu.open = false;
        menu.querySelector('summary').focus();
      }
    });
  }

  function bindTicketNotifications(menu, root, { claims, reviews = [], storageKey, date, escape }) {
    const content = menu.querySelector('[data-ticket-notifications]');
    const count = menu.querySelector('[data-ticket-count]');
    const seenKey = storageKey + '-read-ticket-notifications';
    const claimsPath = root + navigation.find(([id]) => id === 'claims')[2];

    function readSeen() {
      try {
        return new Set(JSON.parse(localStorage.getItem(seenKey)) ?? []);
      } catch {
        return new Set();
      }
    }

    let seen = readSeen();
    let currentClaims = claims;
    let currentReviews = reviews;

    function updateCount() {
      const unread = content.querySelectorAll('[data-ticket-notification] + [data-ticket-unread]').length + currentReviews.filter(item => !item.read).length;
      count.hidden = unread === 0;
      count.textContent = String(unread);
      menu.querySelector('summary').setAttribute('aria-label', unread ? `Notifications, ${unread} unread` : 'Notifications');
    }

    function ticketEvents(records) {
      const events = [];
      for (const claim of [...records].reverse()) {
        for (const ticket of claim.tickets ?? []) {
          const number = encodeURIComponent(ticket.number);
          const href = `${claimsPath}?ticket=${number}#ticket-${number}`;
          const status = ticket.review?.status;
          if (status && ['Approved', 'Partially approved', 'Declined', 'Review complete'].includes(status)) {
            const approvedCents = ticket.review?.decision?.approved;
            const amountText = Number.isFinite(approvedCents)
              ? ` · ${new Intl.NumberFormat('en-SG', { style: 'currency', currency: 'SGD', minimumFractionDigits: 2 }).format(approvedCents / 100)} approved`
              : '';
            events.push({
              key: `${claim.id}:${ticket.number}:decision:${status}`,
              href,
              title: `Ticket ${ticket.number} — ${status}`,
              meta: `${ticket.insurer}${amountText}`
            });
          }
          for (const req of ticket.review?.requests ?? []) {
            if (req.response) continue;
            events.push({
              key: `${claim.id}:${ticket.number}:request:${req.id}`,
              href,
              title: `Document requested on ${ticket.number}: ${req.name}`,
              meta: `${ticket.insurer} · Action needed`
            });
          }
          events.push({
            key: `${claim.id}:${ticket.number}`,
            href,
            title: `Ticket ${ticket.number} created successfully`,
            meta: `${ticket.insurer} · ${date(ticket.date)}`
          });
        }
      }
      return events;
    }

    function update(records, reviewRecords = currentReviews) {
      currentClaims = records;
      currentReviews = reviewRecords;
      const events = ticketEvents(records);
      content.innerHTML = events.length ? `<ul class="plain-list">${events.map(item => `<li>
          <a href="${item.href}" data-ticket-notification="${escape(item.key)}">${escape(item.title)}</a>
          ${seen.has(item.key) ? '' : '<span class="badge" data-ticket-unread>New</span>'}
          <p>${escape(item.meta)}</p>
        </li>`).join('')}</ul>` : '<p>No ticket notifications yet.</p>';
      if (currentReviews.length) {
        content.innerHTML += `<ul class="plain-list">${currentReviews.slice(0, 8).map(item => `<li>
          <a href="${root}features/review-renewal/index.html#notification-${encodeURIComponent(item.id)}" data-review-notification="${escape(item.id)}">${escape(item.title)}</a>
          ${item.read ? '' : '<span class="badge" data-ticket-unread>New</span>'}
          <p>${item.type === 'gap' ? 'Coverage gap' : 'Periodic review'} · ${date(item.createdAt.slice(0, 10))} · ${item.resolvedAt ? 'Completed' : 'Outstanding'}</p>
        </li>`).join('')}</ul>`;
      }
      updateCount();
    }

    menu.addEventListener('click', event => {
      const reviewLink = event.target.closest('[data-review-notification]');
      if (reviewLink) {
        const item = window.Shield?.state.reviewMonitor?.notifications.find(n => n.id === reviewLink.dataset.reviewNotification);
        if (item) {
          item.read = true;
          window.Shield.save();
          document.dispatchEvent(new CustomEvent('shield-review-updated'));
        }
        menu.open = false;
        return;
      }
      const link = event.target.closest('[data-ticket-notification]');
      if (!link) return;
      seen = new Set([...readSeen(), ...seen, link.dataset.ticketNotification]);
      try {
        localStorage.setItem(seenKey, JSON.stringify([...seen]));
      } catch { /* The notification can still be read for this page. */ }
      link.parentElement.querySelector('[data-ticket-unread]')?.remove();
      updateCount();
      menu.open = false;
    });

    window.addEventListener('storage', event => {
      if (event.key === seenKey) {
        seen = readSeen();
        update(currentClaims);
      }
      if (event.key === storageKey) {
        try {
          const saved = JSON.parse(event.newValue);
          update(saved?.claims ?? [], saved?.reviewMonitor?.notifications ?? []);
        } catch { /* Keep the current notification list if the new data is invalid. */ }
      }
    });
    bindNotificationMenu(menu);
    update(claims);
    return update;
  }

  function bindBundleCart(menu, root, { storageKey, escape, money, getCart, removeCartItem }) {
    if (!menu || !getCart) return () => {};
    const itemsContainer = menu.querySelector('[data-cart-items]');
    const countBadge = menu.querySelector('[data-cart-count]');
    const totalBadge = menu.querySelector('[data-cart-total]');
    const checkoutButton = menu.querySelector('[data-cart-checkout]');
    const summaryTrigger = menu.querySelector('summary');

    function update() {
      const { selected, summary } = getCart();
      const count = selected.length;
      countBadge.hidden = count === 0;
      countBadge.textContent = String(count);
      totalBadge.textContent = count ? `${money(summary.totalPremium)} / yr` : 'Empty';
      summaryTrigger.setAttribute('aria-label', count ? `Bundle cart, ${count} ${count === 1 ? 'policy' : 'policies'}` : 'Bundle cart, empty');

      checkoutButton.disabled = count === 0;
      checkoutButton.setAttribute('aria-disabled', String(count === 0));

      itemsContainer.innerHTML = count
        ? `<p class="cart-cover-summary">Total coverage: <strong>${money(summary.totalCoverage)}</strong></p>
          <ul class="plain-list">${selected.map(option => `
            <li class="cart-item">
              <div>
                <strong>${escape(option.name)}</strong>
                <p>${money(option.premium)} / yr · ${escape(option.providers)}</p>
              </div>
              <button type="button" class="text-button" data-cart-remove="${escape(option.id)}" aria-label="Remove ${escape(option.name)} from cart">Remove</button>
            </li>`).join('')}</ul>`
        : '<p class="empty-state">Your bundle cart is empty. Add policies from Insurance options.</p>';
    }

    menu.addEventListener('click', event => {
      const removeButton = event.target.closest('[data-cart-remove]');
      if (removeButton) {
        event.stopPropagation();
        removeCartItem?.(removeButton.dataset.cartRemove);
        update();
        return;
      }
      if (event.target.closest('[data-cart-checkout]')) {
        const { selected } = getCart();
        if (!selected.length) return;
        menu.open = false;
        window.location.href = `${root}features/insurance-options/payment.html`;
      }
    });

    menu.addEventListener('keydown', event => {
      if (event.key === 'Escape' && menu.open) {
        menu.open = false;
        summaryTrigger.focus();
      }
    });

    window.addEventListener('storage', event => {
      if (event.key === storageKey) update();
    });

    update();
    return update;
  }

  function bindToasts(shell, cartMenu) {
    const region = shell.querySelector('[data-toast-region]');
    if (!region) return () => {};

    return ({ title = 'Notification', message = '', openCart = false, tone = 'success', duration = 4500 } = {}) => {
      const toast = document.createElement('div');
      toast.className = tone === 'neutral' ? 'toast toast-neutral' : 'toast';
      toast.setAttribute('role', 'status');

      const icon = document.createElement('span');
      icon.className = 'toast-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = tone === 'neutral' ? '−' : '✓';

      const body = document.createElement('div');
      body.className = 'toast-body';
      const heading = document.createElement('strong');
      heading.textContent = title;
      body.appendChild(heading);
      if (message) {
        const text = document.createElement('p');
        text.textContent = message;
        body.appendChild(text);
      }

      const dismiss = () => {
        clearTimeout(timer);
        toast.remove();
      };

      if (openCart && cartMenu) {
        const actions = document.createElement('div');
        actions.className = 'toast-actions';
        const viewButton = document.createElement('button');
        viewButton.type = 'button';
        viewButton.className = 'text-button';
        viewButton.textContent = 'View cart';
        viewButton.addEventListener('click', () => {
          cartMenu.open = true;
          cartMenu.querySelector('summary')?.focus();
          dismiss();
        });
        actions.appendChild(viewButton);
        body.appendChild(actions);
      }

      const closeButton = document.createElement('button');
      closeButton.type = 'button';
      closeButton.className = 'toast-dismiss';
      closeButton.setAttribute('aria-label', 'Dismiss notification');
      closeButton.textContent = '×';
      closeButton.addEventListener('click', dismiss);

      toast.append(icon, body, closeButton);
      while (region.children.length >= 3) region.firstElementChild.remove();
      region.appendChild(toast);

      let timer = setTimeout(dismiss, duration);
      toast.addEventListener('mouseenter', () => clearTimeout(timer));
      toast.addEventListener('mouseleave', () => { timer = setTimeout(dismiss, 2000); });
    };
  }

  function bindNavigation(shell) {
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

  return { accountPath, render, bindNavigation, bindNotificationMenu };
})();
