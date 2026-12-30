(() => {
  const form = document.getElementById('profile-form');
  const lookupForm = document.getElementById('business-lookup-form');
  const lookupQuery = lookupForm.elements.namedItem('query');
  const lookupFeedback = document.getElementById('business-lookup-feedback');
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
  const overviewLink = document.getElementById('profile-overview-link');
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
  const savedProfile = Shield.state.profile;
  let profileConfirmed = Boolean(savedProfile.name && savedProfile.uen && savedProfile.industry);
  const isSampleProfile = (!workspace || workspace.sample) && savedProfile.name === 'Meridian Goods' &&
    savedProfile.uen === 'SAMPLE-001' && savedProfile.industry === 'Retail & wholesale';
  if (isSampleProfile) profileConfirmed = false;

  for (const [field, value] of Object.entries(savedProfile)) {
    if (isSampleProfile && ['uen', 'industry', 'address'].includes(field)) continue;
    const input = form.elements.namedItem(field);
    if (input) input.value = field === 'industry' ? ShieldSsicPicker.display(value) : value;
  }

  const updateIndustryName = ShieldSsicPicker.bind(form.elements.namedItem('industry'));
  let confirmedValues = JSON.stringify(Shield.formValues(form));

  function updateAssessmentLink() {
    const hasEdits = !form.hidden && JSON.stringify(Shield.formValues(form)) !== confirmedValues;
    const assessment = workspace?.assessment;
    assessmentLink.hidden = !profileConfirmed || hasEdits || Boolean(assessment && !assessment.isDue);
    document.getElementById('sme-profile-actions').hidden =
      saveProfile.hidden && assessmentLink.hidden && (!overviewLink || overviewLink.hidden);
  }

  form.addEventListener('input', updateAssessmentLink);
  lookupQuery.addEventListener('input', () => {
    lookupQuery.removeAttribute('aria-invalid');
    Shield.setFeedback(lookupFeedback, '');
  });

  lookupForm.addEventListener('submit', async event => {
    event.preventDefault();
    const query = lookupQuery.value.trim();
    if (!query) {
      lookupQuery.setAttribute('aria-invalid', 'true');
      Shield.setFeedback(lookupFeedback, 'Enter a UEN or business name to search.', 'error');
      return;
    }

    const searchButton = lookupForm.querySelector('button');
    searchButton.disabled = true;
    lookupQuery.readOnly = true;
    lookupQuery.removeAttribute('aria-invalid');
    Shield.setFeedback(lookupFeedback, 'Searching for the business…', 'info');
    try {
      const business = await ShieldBusinessLookup.findByUenOrName(query);
      if (!business) {
        lookupQuery.setAttribute('aria-invalid', 'true');
        Shield.setFeedback(lookupFeedback, 'No business found in the demo. Check the UEN or enter the full business name.', 'error');
        return;
      }
      for (const [field, value] of Object.entries(business)) {
        form.elements.namedItem(field).value = field === 'industry' ? ShieldSsicPicker.display(value) : value;
      }
      updateSuggestion();
      updateIndustryName();
      updateAssessmentLink();
      Shield.setFeedback(lookupFeedback, 'Business found. Review or edit the details, then confirm the profile.', 'success');
    } catch {
      Shield.setFeedback(lookupFeedback, 'The business search could not be completed. Try again.', 'error');
    } finally {
      searchButton.disabled = false;
      lookupQuery.readOnly = false;
    }
  });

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
    updateAssessmentLink();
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
      Shield.notify('sme-request-feedback', error.message, 'error');
    }
  }

  function showAssessmentStatus() {
    const assessment = workspace.assessment;
    const status = document.getElementById('profile-assessment-status');
    updateAssessmentLink();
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
      lookupForm.hidden = true;
      form.hidden = true;
      saveProfile.hidden = true;
      const summary = document.getElementById('sme-member-profile');
      summary.querySelectorAll('[data-profile-field]').forEach(field => {
        const value = workspace.businessProfile[field.dataset.profileField];
        field.textContent = field.dataset.profileField === 'industry' ? ShieldSsicPicker.display(value) : value;
        field.parentElement.hidden = !value;
      });
      summary.hidden = false;
    }
    showAssessmentStatus();
  } else {
    updateAssessmentLink();
  }

  startProfile.addEventListener('click', () => {
    showSetup('create');
    lookupQuery.focus();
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
      Shield.notify('sme-join-feedback', error.message, 'error');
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
      Shield.notify('sme-join-feedback', error.message, 'error');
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
      Shield.notify('sme-request-feedback', action === 'approve' ? 'Access approved.' : 'Access declined.', 'success');
    } catch (error) {
      Shield.notify('sme-request-feedback', error.message, 'error');
    } finally {
      buttons.forEach(item => { item.disabled = false; });
    }
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const confirmed = Shield.formValues(form);
    const profile = { ...confirmed, industry: ShieldSsicPicker.stored(confirmed.industry) };
    if (!profile.name || !profile.uen || !profile.industry) {
      Shield.notify('profile-feedback', 'Enter a business name, UEN and industry.', 'error');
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
        if (firstSave) {
          setupOptions.hidden = true;
          details.classList.add('two-columns');
          requestPanel.hidden = false;
          document.title = 'Account | SME Shield AI';
          document.querySelector('#profile-page-header h1').textContent = 'Account';
          document.querySelector('.topbar-title').textContent = 'Account';
          document.getElementById('profile-setup-description').hidden = true;
          document.getElementById('sme-profile-heading').textContent = 'Business profile';
          const personalCard = document.querySelector('[data-personal-profile]');
          if (personalCard) {
            personalCard.hidden = false;
            window.ShieldPersonalProfile?.init();
          }
          if (overviewLink) overviewLink.hidden = false;
          refreshRequests();
        }
      } else {
        const previousRevenue = Shield.state.profile.revenue;
        if (previousRevenue && !Shield.state.bcp?.revenueRange) Shield.state.legacyRevenueRange = previousRevenue;
        const previousProfile = Shield.state.profile;
        Shield.state.profile = profile;
        if (!Shield.save()) {
          Shield.state.profile = previousProfile;
          Shield.notify('profile-feedback', 'Could not save this profile in the browser.', 'error');
          return;
        }
      }
      confirmedValues = JSON.stringify(confirmed);
      profileConfirmed = true;
      if (workspace) showAssessmentStatus();
      else updateAssessmentLink();
      document.querySelector('[data-organisation]').textContent = Shield.state.profile.name;
      Shield.notify('profile-feedback', 'Business profile saved.', 'success');
    } catch (error) {
      Shield.notify('profile-feedback', error.message, 'error');
    } finally {
      saveProfile.disabled = false;
    }
  });

})();
