window.Shield = (() => {
  const key = 'sme-shield-demo-v1';
  const root = document.body.dataset.root ?? './';
  const page = document.body.dataset.page;
  let state = ShieldDemoData.create();
  let storageAvailable = true;

  try {
    const saved = localStorage.getItem(key);
    if (saved) state = { ...state, ...JSON.parse(saved) };
  } catch {
    storageAvailable = false;
  }

  function save() {
    try {
      localStorage.setItem(key, JSON.stringify(state));
    } catch {
      storageAvailable = false;
      document.querySelectorAll('[data-storage-notice]').forEach(notice => {
        notice.hidden = false;
      });
    }
  }

  function reset() {
    state = ShieldDemoData.create();
    save();
  }

  function escape(value) {
    const replacements = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return String(value ?? '').replace(/[&<>"']/g, char => replacements[char]);
  }

  function money(value) {
    return new Intl.NumberFormat('en-SG', {
      style: 'currency', currency: 'SGD', maximumFractionDigits: 0
    }).format(value);
  }

  function date(value) {
    return value ? new Intl.DateTimeFormat('en-SG', {
      day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'
    }).format(new Date(`${value}T00:00:00Z`)) : '—';
  }

  function uid() {
    return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  function notify(id, message) {
    document.getElementById(id).textContent = message;
  }

  function formValues(form) {
    const values = Object.fromEntries(new FormData(form));
    return Object.fromEntries(Object.entries(values).map(([key, value]) => [
      key, typeof value === 'string' ? value.trim() : value
    ]));
  }

  function renewals() {
    const dueBy = ShieldDemoData.dateFromToday(45);
    return state.policies.filter(policy => policy.renewal <= dueBy)
      .sort((first, second) => first.renewal.localeCompare(second.renewal));
  }

  ShieldShell.render(root, page, state.profile.name);
  if (!storageAvailable) {
    document.querySelectorAll('[data-storage-notice]').forEach(notice => {
      notice.hidden = false;
    });
  }

  return { get state() { return state; }, root, save, reset, escape, money, date, uid, notify, formValues, renewals };
})();
