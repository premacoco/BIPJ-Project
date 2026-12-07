// Shared frontend repository. Load after shared/main.js; no server or extraction API.
window.ShieldFinancial = (() => {
  const key = `${Shield.storageKey}-business-financial-v1`;
  const fields = [
    ['annualRevenue', 'Annual revenue', 'Sales and service income for the reporting period.'],
    ['totalAssets', 'Total assets', 'Total business assets at the end of the period.'],
    ['equipmentValue', 'Equipment and machinery value', 'Value of equipment and machinery included in total assets.'],
    ['inventoryValue', 'Inventory value', 'Value of stock held at the end of the period.'],
    ['propertyContentsValue', 'Property and business contents value', 'Property and contents, excluding equipment and inventory already listed.'],
    ['operatingExpenses', 'Annual operating expenses', 'Total costs of running the business for the reporting period.']
  ];
  function sampleValues(year = 2025) {
    const newer = year >= 2025;
    return { periodStart: `${year}-01-01`, periodEnd: `${year}-12-31`, annualRevenue: newer ? 2850000 : 2400000,
      totalAssets: newer ? 1450000 : 1200000, equipmentValue: newer ? 380000 : 300000,
      inventoryValue: newer ? 420000 : 350000, propertyContentsValue: newer ? 450000 : 400000,
      operatingExpenses: newer ? 2320000 : 2040000 };
  }
  function initial() {
    const sample = !Shield.smeWorkspace || Boolean(Shield.smeWorkspace.sample);
    return { version: 1, business: sample ? { employees: 28, locations: 2, activities: 'Retail and distribution of household goods, including online sales.' } : {},
      records: sample ? [2024, 2025].map(year => ({ ...sampleValues(year), id: `sample-${year}`, source: 'Sample data',
        submittedAt: `${year + 1}-02-15T02:00:00.000Z`, updatedAt: `${year + 1}-02-15T02:00:00.000Z` })) : [] };
  }
  function read() {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return initial();
      const data = JSON.parse(raw);
      if (data.version !== 1 || !Array.isArray(data.records) || !data.business) throw new Error();
      return data;
    } catch { throw new Error('Financial data could not be read from browser storage. Check browser storage access before continuing.'); }
  }
  function write(data) {
    try { localStorage.setItem(key, JSON.stringify(data)); }
    catch { throw new Error('Could not save financial data. Browser storage may be blocked or full. Your changes have not been saved.'); }
    window.dispatchEvent(new Event('shield-financial-change'));
  }
  function getHistory() { return read().records.sort((a, b) => b.periodEnd.localeCompare(a.periodEnd) || b.updatedAt.localeCompare(a.updatedAt)); }
  function getLatest() { return getHistory()[0] ?? null; }
  function getBusiness() { return { ...read().business, ...Shield.state.profile }; }
  function saveBusiness(business) {
    for (const field of ['employees', 'locations']) {
      if (!Number.isSafeInteger(business[field]) || business[field] < (field === 'locations' ? 1 : 0) || business[field] > 1000000) throw new Error('Enter valid whole numbers for employees and locations.');
    }
    if (!business.activities?.trim() || business.activities.length > 1000) throw new Error('Describe the main business activities in up to 1,000 characters.');
    const data = read(); data.business = { employees: business.employees, locations: business.locations, activities: business.activities.trim() }; write(data);
  }
  function saveRecord(values, id = null) {
    for (const name of ['periodStart', 'periodEnd']) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(values[name]) || !Number.isFinite(Date.parse(values[name])) || new Date(values[name]).toISOString().slice(0, 10) !== values[name]) throw new Error('Enter valid reporting dates.');
    }
    if (values.periodStart > values.periodEnd) throw new Error('The reporting end date must be on or after the start date.');
    for (const [name] of fields) if (typeof values[name] !== 'number' || !Number.isFinite(values[name]) || values[name] < 0 || values[name] > 1e12) throw new Error('Enter a non-negative SGD amount of up to 1 trillion in every financial field.');
    if (values.equipmentValue + values.inventoryValue + values.propertyContentsValue > values.totalAssets + 0.01) throw new Error('Equipment, inventory and property/contents combined cannot exceed total assets. Check for double counting.');
    const data = read();
    const old = id ? data.records.find(record => record.id === id) : null;
    if (id && !old) throw new Error('This record was removed. Start a new record.');
    // Changing the period while editing creates a new snapshot.
    const samePeriod = old && old.periodStart === values.periodStart && old.periodEnd === values.periodEnd;
    if (data.records.some(record => record.id !== (samePeriod ? id : null) && record.periodStart === values.periodStart && record.periodEnd === values.periodEnd)) throw new Error('This reporting period already exists. Edit its record from history.');
    const now = new Date().toISOString();
    const record = { id: samePeriod ? id : Shield.uid(), periodStart: values.periodStart, periodEnd: values.periodEnd,
      submittedAt: samePeriod ? old.submittedAt : now, updatedAt: now, source: values.document ? 'Simulated extraction' : 'Manual entry',
      document: values.document ? { name: values.document.name, type: values.document.type, status: 'Reviewed and confirmed' } : null };
    for (const [name] of fields) record[name] = values[name];
    data.records = samePeriod ? data.records.map(item => item.id === id ? record : item) : [...data.records, record];
    write(data); return record;
  }
  function deleteRecord(id) { const data = read(); data.records = data.records.filter(record => record.id !== id); write(data); }
  return { storageKey: key, fields, sampleValues, getBusiness, getLatest, getHistory, saveBusiness, saveRecord, deleteRecord };
})();
