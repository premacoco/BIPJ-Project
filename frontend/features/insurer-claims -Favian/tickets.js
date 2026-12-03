window.InsurerTickets = (() => {
  const reviewKey = 'sme-shield-insurer-reviews-v1';
  const { insurerKey } = ShieldDemoData;
  const organisation = insurerKey(document.getElementById('insurer-organisation').textContent);
  let delivered = [];
  let deliveredVersion = '[]';

  function storedReviews() {
    try {
      return JSON.parse(localStorage.getItem(reviewKey)) ?? {};
    } catch {
      return {};
    }
  }

  function load() {
    Shield.refresh();
    const { claims, profile } = Shield.state;
    const reviews = storedReviews();
    const local = [...claims].reverse().flatMap(claim => (claim.tickets ?? [])
      .filter(ticket => insurerKey(ticket.insurer) === organisation)
      .map(ticket => ({
        ...ticket, id: `${claim.id}:${ticket.number}`, business: profile.name, category: claim.category,
        incidentDate: claim.incidentDate, description: claim.description
      })));
    const byId = new Map([...local, ...delivered].map(ticket => [ticket.id, ticket]));
    return [...byId.values()].sort((first, second) => second.date.localeCompare(first.date)).map(ticket => ({
      ...ticket, review: reviews[ticket.id] ?? { status: 'New', read: false, activity: [] }
    }));
  }

  async function refreshDelivered() {
    const response = await fetch('/api/insurer/claim-tickets', { cache: 'no-store' });
    if (response.status === 401) {
      window.location.assign('/login.html');
      return false;
    }
    if (!response.ok) throw new Error('Could not load the insurer inbox.');
    const { tickets } = await response.json();
    const version = JSON.stringify(tickets);
    if (version === deliveredVersion) return false;
    delivered = tickets;
    deliveredVersion = version;
    return true;
  }

  function saveReview(ticket, review) {
    try {
      const reviews = storedReviews();
      reviews[ticket.id] = review;
      localStorage.setItem(reviewKey, JSON.stringify(reviews));
      return true;
    } catch {
      return false;
    }
  }

  function url(ticket) {
    return '/account/insurer?' + new URLSearchParams({ ticket: ticket.id });
  }

  return { reviewKey, load, refreshDelivered, saveReview, url };
})();
