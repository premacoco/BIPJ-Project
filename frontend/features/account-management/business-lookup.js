(() => {
  const demoBusinesses = [
    {
      uen: 'T26LL1234D',
      name: 'Meridian Goods',
      industry: 'Retail sale in non-specialised stores n.e.c. - 47109',
      address: "18 Meridian Grove, #04-07, Singapore 528418"
    },
    {
      uen: 'T26LP0142K',
      name: 'AIP Crossroad Limited Partnership',
      industry: 'Holding companies of firms engaged in non-financial and insurance activities - 64202',
      address: '9 Temasek Boulevard, #12-01, Suntec Tower Two, Singapore 038989'
    },
    {
      uen: 'T26LL0814D',
      name: 'Aureka LLP',
      industry: 'Training courses n.e.c. - 85509',
      address: '203 Toa Payoh North, #01-1117, Toa Payoh Spring, Singapore 310203'
    }
  ];

  function normalise(value) {
    return value.trim().replace(/\s+/g, ' ').toUpperCase();
  }

  // Replace this lookup with a call to the application's ACRA endpoint when available.
  async function findByUenOrName(query) {
    const search = normalise(query);
    if (!search) return null;
    const exact = demoBusinesses.find(({ uen, name }) => search === uen || search === normalise(name));
    if (exact) return exact;
    return demoBusinesses.find(({ uen, name }) => uen.includes(search) || normalise(name).includes(search)) ?? null;
  }

  window.ShieldBusinessLookup = { findByUenOrName };
})();
