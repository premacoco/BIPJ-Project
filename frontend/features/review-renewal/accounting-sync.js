/* Local accounting-connection simulator. Never contacts Xero or stores credentials. */
window.ShieldAccounting = (() => {
  const interval = 60000;
  const keys = ['revenue', 'equipment', 'inventory'];
  function init(state) {
    const monitor = ShieldReview.init(state);
    return monitor.accounting ??= { connected: false, autoSync: false, scenario: 'growth', lastSync: null, nextSync: null, snapshot: null };
  }
  function connect(state) {
    const connection = init(state);
    if (connection.connected) return connection;
    Object.assign(connection, { connected: true, provider: 'Xero', organisation: 'Meridian Goods (sample)',
      baseline: Object.fromEntries(keys.map(key => [key, ShieldReview.init(state).business[key]])),
      assetLimit: Math.max(0, ...state.policies.filter(p => p.category === 'Assets').map(p => Number(p.limit) || 0)),
      lastSync: null, nextSync: null, snapshot: null, autoSync: false });
    return connection;
  }
  function disconnect(state) {
    Object.assign(init(state), { connected: false, autoSync: false, baseline: null, snapshot: null, lastSync: null, nextSync: null });
  }
  function setScenario(state, scenario) {
    if (!['growth', 'stable'].includes(scenario)) throw new Error('Choose a valid sample sync scenario.');
    init(state).scenario = scenario;
  }
  function setAuto(state, enabled, now = Date.now()) {
    const connection = init(state);
    if (!connection.connected) throw new Error('Connect the sample Xero organisation first.');
    connection.autoSync = Boolean(enabled);
    connection.nextSync = enabled ? new Date(now + interval).toISOString() : null;
  }
  function due(state, now = Date.now()) {
    const c = init(state);
    return c.connected && c.autoSync && (!c.nextSync || Date.parse(c.nextSync) <= now);
  }
  function sync(state, now = Date.now()) {
    const c = init(state);
    if (!c.connected) throw new Error('Connect the sample Xero organisation first.');
    const figures = { ...c.baseline };
    if (c.scenario === 'growth') {
      figures.revenue = Math.min(1e12, Math.round(figures.revenue * 1.25));
      figures.equipment = Math.min(1e12, Math.max(figures.equipment + 40000, c.assetLimit + 40000));
      figures.inventory = Math.min(1e12, Math.round(figures.inventory * 1.2));
    }
    // Only these three financial fields are imported. Other business declarations stay intact.
    ShieldReview.validate({ ...ShieldReview.init(state).business, ...figures });
    c.snapshot = figures;
    c.lastSync = new Date(now).toISOString();
    c.nextSync = c.autoSync ? new Date(now + interval).toISOString() : null;
    return changes(state);
  }
  function changes(state) {
    const snapshot = init(state).snapshot;
    const business = ShieldReview.init(state).business;
    return snapshot ? ShieldReview.diff(business, { ...business, ...snapshot }) : [];
  }
  function draft(state) {
    const c = init(state);
    if (!c.connected || !c.snapshot) throw new Error('Sync the sample organisation before reviewing changes.');
    return { ...ShieldReview.init(state).business, ...c.snapshot };
  }
  return { init, connect, disconnect, setScenario, setAuto, due, sync, changes, draft, interval };
})();
