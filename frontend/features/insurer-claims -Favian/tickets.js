window.InsurerTickets = (() => {
  const reviewKey = 'sme-shield-insurer-reviews-v1' + ShieldShell.accountPath('');
  const ticketsPath = ShieldShell.accountPath('/api/insurer/claim-tickets');
  const { insurerKey } = ShieldDemoData;
  const organisation = insurerKey(document.getElementById('insurer-organisation').textContent);
  let delivered = [];
  let deliveredVersion = '[]';
  let reviewVersion = 0;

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
      ...ticket, review: {
        ...(ticket.review ?? { status: 'New', activity: [], requests: [] }),
        read: reviews[ticket.id]?.read === true
      }
    }));
  }

  async function refreshDelivered() {
    const beforeReview = reviewVersion;
    const response = await fetch(ticketsPath, { cache: 'no-store' });
    if (response.status === 401) {
      window.location.assign('/login.html');
      return false;
    }
    if (!response.ok) throw new Error('Could not load the insurer inbox.');
    const { tickets } = await response.json();
    if (beforeReview !== reviewVersion) return false;
    const version = JSON.stringify(tickets);
    if (version === deliveredVersion) return false;
    delivered = tickets;
    deliveredVersion = version;
    return true;
  }

  function markRead(ticket) {
    try {
      const reviews = storedReviews();
      reviews[ticket.id] = { read: true };
      localStorage.setItem(reviewKey, JSON.stringify(reviews));
      return true;
    } catch {
      return false;
    }
  }

  async function updateReview(ticket, status, document) {
    const response = await fetch(ticketsPath, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: ticket.id, status, document })
    });
    if (response.status === 401) {
      window.location.assign('/login.html');
      throw new Error('Log in to continue reviewing.');
    }
    if (response.status === 405) {
      throw new Error('The running preview has an older review API. Restart the preview with your insurer invite, then log in again.');
    }
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? 'Could not update the review.');
    reviewVersion += 1;
    delivered = [...delivered.filter(item => item.id !== ticket.id), result.ticket];
    deliveredVersion = JSON.stringify(delivered);
    markRead(ticket);
    return result.message;
  }

  function url(ticket) {
    return ShieldShell.accountPath('/account/insurer') + '?' + new URLSearchParams({ ticket: ticket.id });
  }

  return { reviewKey, load, refreshDelivered, markRead, updateReview, url };
})();
