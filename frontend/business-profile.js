(() => {
  const form = document.getElementById('profile-form');
  const website = form.elements.namedItem('website');
  const businessName = form.elements.namedItem('name');
  const useSuggestion = document.getElementById('use-company-name');
  const workspace = Shield.smeWorkspace;
  const accountPage = new URLSearchParams(location.search).get('account') === '1';
  if (accountPage && !workspace) {
    window.location.replace('/login.html');
    return;
  }
  const assessmentLink = document.getElementById('profile-assessment-link');
  const saveProfile = document.getElementById('save-sme-profile');
  const setupOptions = document.getElementById('sme-setup-options');
  const startProfile = document.getElementById('start-sme-profile');
  const startJoin = document.getElementById('start-sme-join');
  const details = document.getElementById('sme-profile-details');
  const joinPanel = document.getElementById('sme-join-panel');
  const joinForm = document.getElementById('sme-join-form');
  const joinUen = joinForm.elements.namedItem('uen');
  const pending = document.getElementById('sme-join-pending');
  const requestPanel = document.getElementById('sme-access-requests');
  const requestList = document.getElementById('sme-request-list');
  const accessPath = ShieldShell.accountPath('/api/auth/sme-access');
  const workspacePath = ShieldShell.accountPath('/account/sme');
  for (const [field, value] of Object.entries(Shield.state.profile)) {
    const input = form.elements.namedItem(field);
    if (input) input.value = value;
  }

  async function workspaceRequest(path, method, values) {
    const response = await fetch(path, {
      method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(values)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? 'Could not save the workspace changes.');
    return result;
  }

  function companyFromWebsite(value) {
    try {
      const url = new URL(value);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
      const parts = url.hostname.replace(/\.$/, '').split('.');
      const countrySuffix = parts.at(-1).length === 2 &&
        ['com', 'co', 'net', 'org', 'gov', 'edu', 'ac'].includes(parts.at(-2));
      const label = parts.at(countrySuffix ? -3 : -2) ?? '';
      if (!/^[a-z0-9-]+$/.test(label) || !/[a-z]/.test(label) || label.startsWith('xn--')) return '';
      return label.split('-').filter(Boolean).map(word => word[0].toUpperCase() + word.slice(1)).join(' ');
    } catch {
      return '';
    }
  }

  let suggestion = '';
  function updateSuggestion() {
    suggestion = companyFromWebsite(website.value);
    useSuggestion.hidden = !suggestion || businessName.value.trim().toLowerCase() === suggestion.toLowerCase();
    useSuggestion.textContent = `Use ${suggestion}`;
  }
  website.addEventListener('input', updateSuggestion);
  businessName.addEventListener('input', updateSuggestion);
  useSuggestion.addEventListener('click', () => {
    businessName.value = suggestion;
    updateSuggestion();
    businessName.focus();
  });
  updateSuggestion();

  function showSetup(mode) {
    const byDomain = mode === 'domain';
    setupOptions.hidden = mode === 'pending';
    document.getElementById('sme-existing-profile-prompt').hidden = mode !== 'create';
    startProfile.hidden = mode === 'create';
    startJoin.hidden = mode === 'join';
    details.hidden = mode !== 'create';
    joinPanel.hidden = mode === 'create';
    joinForm.hidden = mode === 'pending';
    document.getElementById('sme-domain-match').hidden = !byDomain;
    document.getElementById('sme-join-uen').hidden = byDomain;
    joinUen.disabled = byDomain;
    pending.hidden = mode !== 'pending';
  }

  function renderRequests(requests) {
    requestList.innerHTML = requests.length ? `<ul class="plain-list">${requests.map(request => `
      <li>
        <strong>${Shield.escape(request.name || request.email)}</strong>
        <p>${Shield.escape(request.email)}</p>
        <div class="actions" data-request-id="${Shield.escape(request.id)}">
          <button type="button" data-decision="approve">Approve</button>
          <button type="button" class="secondary" data-decision="decline">Decline</button>
        </div>
      </li>`).join('')}</ul>` : '<p class="empty-state">No pending requests.</p>';
  }

  async function refreshRequests() {
    try {
      const { requests } = await workspaceRequest(accessPath, 'GET');
      renderRequests(requests);
    } catch (error) {
      Shield.notify('sme-request-feedback', error.message);
    }
  }

  function showAssessmentStatus() {
    const assessment = workspace.assessment;
    const status = document.getElementById('profile-assessment-status');
    assessmentLink.hidden = !workspace.businessProfile || Boolean(assessment && !assessment.isDue);
    document.getElementById('sme-profile-actions').hidden = saveProfile.hidden && assessmentLink.hidden;
    assessmentLink.textContent = assessment ? 'Review risk assessment' : 'Start risk assessment';
    status.hidden = !assessment;
    if (!assessment) return;
    status.textContent = assessment.industryChanged
      ? 'Review due because the industry changed.'
      : assessment.isDue
        ? `Risk assessment review due ${Shield.date(assessment.reviewDate)}.`
        : `Risk assessment complete. Next review ${Shield.date(assessment.reviewDate)}.`;
  }

  if (workspace) {
    document.getElementById('sample-profile-policies').hidden = true;
    details.classList.toggle('two-columns', Boolean(workspace.businessProfile && workspace.canManageProfile));
    if (accountPage || workspace.businessProfile) {
      document.title = 'Account | SME Shield AI';
      document.querySelector('#profile-page-header h1').textContent = 'Account';
      document.querySelector('.topbar-title').textContent = 'Account';
      document.getElementById('profile-setup-description').hidden = Boolean(workspace.businessProfile);
      document.querySelector('[data-personal-profile]').hidden = false;
    }
    if (!workspace.businessProfile) {
      document.getElementById('sme-profile-heading').textContent = 'Set up your business profile';
      if (workspace.joinPending) showSetup('pending');
      else showSetup(workspace.canRequestByDomain ? 'domain' : 'create');
    } else if (workspace.canManageProfile) {
      requestPanel.hidden = false;
      refreshRequests();
    } else {
      form.hidden = true;
      saveProfile.hidden = true;
      const summary = document.getElementById('sme-member-profile');
      summary.querySelectorAll('[data-profile-field]').forEach(field => {
        const value = workspace.businessProfile[field.dataset.profileField];
        field.textContent = value;
        field.parentElement.hidden = !value;
      });
      summary.hidden = false;
    }
    showAssessmentStatus();
  }

  startProfile.addEventListener('click', () => {
    showSetup('create');
    businessName.focus();
  });
  startJoin.addEventListener('click', () => {
    showSetup('join');
    Shield.notify('sme-join-feedback', '');
    joinUen.focus();
  });
  document.getElementById('refresh-sme-requests').addEventListener('click', refreshRequests);

  joinForm.addEventListener('submit', async event => {
    event.preventDefault();
    const button = joinForm.querySelector('[type="submit"]');
    button.disabled = true;
    try {
      const request = joinUen.disabled ? { byDomain: true } : { uen: joinUen.value };
      await workspaceRequest(accessPath, 'POST', request);
      Shield.notify('sme-join-feedback', '');
      showSetup('pending');
      pending.querySelector('a').focus();
    } catch (error) {
      Shield.notify('sme-join-feedback', error.message);
    } finally {
      button.disabled = false;
    }
  });

  document.getElementById('cancel-sme-join').addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await workspaceRequest(accessPath, 'DELETE');
      window.location.assign(workspacePath);
    } catch (error) {
      Shield.notify('sme-join-feedback', error.message);
    } finally {
      button.disabled = false;
    }
  });

  requestList.addEventListener('click', async event => {
    const button = event.target.closest('[data-decision]');
    if (!button) return;
    const { requestId: id } = button.closest('[data-request-id]').dataset;
    const action = button.dataset.decision;
    const buttons = button.parentElement.querySelectorAll('button');
    buttons.forEach(item => { item.disabled = true; });
    try {
      const { requests } = await workspaceRequest(accessPath, 'PATCH', { id, action });
      renderRequests(requests);
      Shield.notify('sme-request-feedback', action === 'approve' ? 'Access approved.' : 'Access declined.');
    } catch (error) {
      Shield.notify('sme-request-feedback', error.message);
    } finally {
      buttons.forEach(item => { item.disabled = false; });
    }
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const profile = Shield.formValues(form);
    if (!profile.name || !profile.uen) {
      Shield.notify('profile-feedback', 'Enter a business name and UEN.');
      return;
    }
    saveProfile.disabled = true;
    try {
      if (workspace) {
        const firstSave = !workspace.businessProfile;
        const { profile: saved, assessment } = await workspaceRequest(ShieldShell.accountPath('/api/auth/business-profile'), 'PUT', profile);
        workspace.businessProfile = saved;
        workspace.assessment = assessment;
        Shield.state.profile = saved;
        showAssessmentStatus();
        if (firstSave) {
          window.location.assign(workspacePath);
          return;
        }
      } else {
        const previousRevenue = Shield.state.profile.revenue;
        if (previousRevenue && !Shield.state.bcp?.revenueRange) Shield.state.legacyRevenueRange = previousRevenue;
        Shield.state.profile = profile;
        if (!Shield.save()) {
          Shield.notify('profile-feedback', 'Could not save this profile in the browser.');
          return;
        }
      }
      document.querySelector('[data-organisation]').textContent = Shield.state.profile.name;
      Shield.notify('profile-feedback', 'Business profile saved.');
    } catch (error) {
      Shield.notify('profile-feedback', error.message);
    } finally {
      saveProfile.disabled = false;
    }
  });

})();
