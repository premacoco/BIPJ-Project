(() => {
  const panel = document.getElementById('insurer-access');
  const heading = document.getElementById('insurer-access-heading');
  const status = document.getElementById('insurer-access-status');
  const list = document.getElementById('insurer-access-requests');
  const template = document.getElementById('insurer-access-request');
  const requestButton = document.getElementById('request-insurer-access');
  const refreshButton = document.getElementById('refresh-insurer-access');
  const feedback = document.getElementById('insurer-access-feedback');
  const inbox = document.getElementById('insurer-inbox-link');
  const accessPath = ShieldShell.accountPath('/api/auth/insurer-access');
  const memberMessages = {
    'not-requested': 'Request access to your organisation’s claims inbox. The insurer account owner will review it.',
    pending: 'Your request is pending. Check access after the insurer account owner approves it.',
    declined: 'The insurer account owner declined your request. You can contact them or request access again.'
  };
  let access;
  let busy = false;

  function setFeedback(message, tone = '') {
    feedback.textContent = message;
    if (!message || !tone) delete feedback.dataset.tone;
    else feedback.dataset.tone = tone;
    feedback.setAttribute('role', message && tone === 'error' ? 'alert' : 'status');
  }

  function render(data) {
    access = data.access;
    const isOwner = access.canManageAccess;
    const isApproved = access.status === 'approved';
    inbox.hidden = !isApproved;
    document.getElementById('insurer-overview-link').hidden = !isApproved;
    document.getElementById('insurer-policies-link').hidden = !isApproved;
    panel.hidden = isApproved && !isOwner;
    heading.textContent = isOwner ? 'Team access requests' : 'Claims inbox access';
    requestButton.hidden = isApproved || access.status === 'pending';
    requestButton.textContent = access.status === 'declined' ? 'Request again' : 'Request access';
    refreshButton.hidden = !isOwner && access.status !== 'pending';
    refreshButton.textContent = isOwner ? 'Refresh requests' : 'Check access';
    list.hidden = data.requests.length === 0;
    status.hidden = isOwner && data.requests.length > 0;
    status.textContent = isOwner ? 'No pending requests.' : (memberMessages[access.status] ?? '');
    list.replaceChildren(...data.requests.map(request => {
      const row = template.content.firstElementChild.cloneNode(true);
      row.dataset.requestId = request.id;
      row.querySelector('[data-request-name]').textContent = request.name || request.email;
      row.querySelector('[data-request-email]').textContent = request.email;
      return row;
    }));
  }

  async function update(method, body) {
    if (busy) return;
    busy = true;
    const buttons = [...panel.querySelectorAll('button')];
    buttons.forEach(button => { button.disabled = true; });
    setFeedback('');
    try {
      const response = await fetch(accessPath, {
        method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
      });
      if (response.status === 401) {
        window.location.assign('/login.html');
        return;
      }
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'Could not update insurer access.');
      const justApproved = access?.status === 'pending' && result.access.status === 'approved';
      render(result);
      if (justApproved) {
        window.location.assign(inbox.href);
      } else if (method === 'PATCH') {
        setFeedback(body.action === 'approve' ? 'Access approved.' : 'Access declined.', 'success');
      }
    } catch (error) {
      panel.hidden = false;
      setFeedback(error.message, 'error');
      if (!access) refreshButton.hidden = false;
    } finally {
      buttons.forEach(button => { button.disabled = false; });
      busy = false;
      if (method === 'POST' && access?.status === 'pending') refreshButton.focus();
      if (method === 'PATCH') refreshButton.focus();
    }
  }

  requestButton.addEventListener('click', () => update('POST'));
  refreshButton.addEventListener('click', () => update('GET'));
  list.addEventListener('click', event => {
    const button = event.target.closest('[data-decision]');
    if (!button) return;
    const { requestId: id } = button.closest('[data-request-id]').dataset;
    update('PATCH', { id, action: button.dataset.decision });
  });
  update('GET');
})();
