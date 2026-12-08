(() => {
  // Each trait is something an owner already knows about their business, in plain language.
  // It maps to one canonical coverage gap so My Policies & Gaps, Insurance Options and
  // Overview keep working from the same records.
  const traits = [
    {
      id: 'online-sales',
      label: 'You sell online or take card or digital payments',
      hint: 'Your website, app or payment system holds customer data and can be hit by fraud, a breach or downtime.',
      finding: { id: 'cyber-recovery', category: 'Cyber', title: 'Cyber recovery costs' },
      evidence: 'You told us you sell online or take digital payments, so a breach or outage could expose customer data and stop sales. Your recorded policies do not show incident response or data recovery cover.'
    },
    {
      id: 'moves-goods',
      label: 'You hold stock or move goods through suppliers and shipping',
      hint: 'Goods in storage or transit can be lost, damaged or delayed before they reach you or your customers.',
      finding: { id: 'cargo-delay', category: 'Supply chain', title: 'Losses from shipping delays' },
      evidence: 'You told us you hold stock or move goods through shipping. Your recorded cargo cover may not pay for losses caused by late or failed delivery.'
    },
    {
      id: 'costly-equipment',
      label: 'Your work depends on specialised or costly equipment',
      hint: 'If critical machinery or hardware fails, production or service can stop until it is repaired or replaced.',
      finding: { id: 'equipment-breakdown', category: 'Assets', title: 'Critical equipment breakdown' },
      evidence: 'You told us your work depends on specialised or costly equipment. Your recorded property cover may not include standalone machinery breakdown.'
    },
    {
      id: 'key-supplier',
      label: 'You rely on one main supplier or partner',
      hint: 'If that supplier shuts down or cannot deliver, your own operations can stall with little warning.',
      finding: { id: 'supplier-interruption', category: 'Supply chain', title: 'Losses from supplier shutdown' },
      evidence: 'You told us you rely on one main supplier. Your recorded interruption cover may not extend to a shutdown at that supplier.'
    },
    {
      id: 'outsourced-it',
      label: 'You outsource your IT or rely on an external IT provider',
      hint: 'An outage at your IT or cloud provider can take your systems offline even when nothing is wrong on your side.',
      finding: { id: 'vendor-outage', category: 'Cyber', title: 'Downtime from outsourced IT outages' },
      evidence: 'You told us you rely on an outsourced or external IT provider. Your recorded liability cover may not pay for downtime caused by a third-party system.'
    },
    {
      id: 'employs-staff',
      label: 'You employ staff or hire workers',
      hint: 'If you employ staff, work injury compensation insurance is required by law in Singapore for the employees the Act covers.',
      finding: { id: 'wica-cover', category: 'Liability', title: 'Work injury compensation (WICA)' },
      evidence: 'You told us you employ staff. Under the Work Injury Compensation Act, you must hold work injury compensation insurance for the employees it covers. Your recorded policies do not show this cover.'
    }
  ];

  // Published Singapore SME sources that ground the risk areas and the underinsurance view.
  // The dollar figures stay illustrative; these establish that the gaps are real and common.
  const sources = {
    qbe: {
      text: 'QBE Singapore SME Survey 2025',
      url: 'https://www.qbe.com/sg/newsroom/risk-insights-and-expertise/many-smes-underinsured-taking-unnecessary-risks',
      blurb: 'Most SMEs hold only the cover they are required to, and stay underinsured against business interruption and inventory loss.'
    },
    csa: {
      text: 'CSA Singapore Cybersecurity Health Report 2025',
      url: 'https://www.csa.gov.sg/news-events/press-releases/cyber-incidents-remain-widespread-new-helpline-launched-to-support-organisations/',
      blurb: 'Most organisations in Singapore reported at least one cyber incident in the past year.'
    },
    marsh: {
      text: 'Marsh Asia SME claims data',
      url: 'https://www.marsh.com/sg/en/services/small-business-insurance/insights/asia-sme-property-damage-business-interruption-claims-pdbi-loss-data-solution.html',
      blurb: 'Property and business-interruption claims data for Asia SMEs, used as the basis for equipment and property exposure.'
    },
    mom: {
      text: 'MOM Work Injury Compensation Act',
      url: 'https://www.mom.gov.sg/workplace-safety-and-health/work-injury-compensation',
      blurb: 'Employers must hold work injury compensation insurance for the employees the Act covers.'
    }
  };

  // Per-finding basis (what the figure represents) and its main source. Kept out of the stored
  // gap so the downstream contract is unchanged; looked up by id at render time.
  const findingInfo = {
    'cyber-recovery': { basis: 'Represents incident response, data restoration and lost online sales while your systems are down.', source: 'csa' },
    'cargo-delay': { basis: 'Represents the value of stock lost or spoiled when a shipment arrives late or fails.', source: 'qbe' },
    'equipment-breakdown': { basis: 'Represents repairing or replacing critical equipment plus income lost while it is out of action.', source: 'marsh' },
    'supplier-interruption': { basis: 'Represents income lost while a key supplier cannot deliver.', source: 'qbe' },
    'vendor-outage': { basis: 'Represents revenue lost during downtime caused by an outage at your IT or cloud provider.', source: 'csa' },
    'wica-cover': { basis: 'Represents medical costs and compensation you would pay directly for a work injury if you are uninsured.', source: 'mom' }
  };

  // Findings that are a legal requirement, not a modelled exposure, so they are shown as
  // mandatory rather than scored and always carry High severity.
  const statutoryFindings = new Set(['wica-cover']);
  // Baseline estimates kept in this feature for findings not in the shared demo data, so the
  // shared records stay untouched.
  const localEstimates = { 'wica-cover': 60000 };

  // Quick-start examples tick the traits a typical business of that kind would recognise.
  const presets = {
    retailer: ['online-sales', 'moves-goods'],
    manufacturer: ['costly-equipment', 'key-supplier'],
    services: ['outsourced-it']
  };

  // Annual revenue scales the illustrative exposure. The mid band is the baseline (factor 1),
  // so the default figures match the shared demo numbers until an owner states their size.
  const revenueBands = {
    micro: { label: 'Under $250k', factor: 0.4 },
    small: { label: '$250k to $1M', factor: 0.7 },
    mid: { label: '$1M to $5M', factor: 1 },
    large: { label: 'Over $5M', factor: 1.6 }
  };

  // Transparent risk score. Each finding earns points from three named factors so the rating
  // reads as analysis, not a lookup. Likelihood is fixed per risk; the other two move with the
  // owner's revenue and their actual policy records. Weights are tuned so the default band
  // reproduces the original High/Medium severities.
  const likelihood = {
    'cyber-recovery': 40,
    'cargo-delay': 26,
    'equipment-breakdown': 38,
    'supplier-interruption': 28,
    'vendor-outage': 38,
    'wica-cover': 38
  };
  const FINANCIAL_REF = 180000; // exposure that earns the full financial-impact points

  function scoreFinding(finding, amount) {
    const likeScore = likelihood[finding.id] ?? 30;
    const financeScore = Math.round(Math.min(30, (amount / FINANCIAL_REF) * 30));
    const policy = Shield.state.policies.find(record => record.category === finding.category);
    const coverScore = policy ? 12 : 25;
    const total = likeScore + financeScore + coverScore;
    const priority = total >= 68 ? 'High' : total >= 40 ? 'Medium' : 'Low';
    return {
      total, priority,
      factors: [
        { label: 'How likely for a business like yours', points: likeScore, max: 45 },
        { label: 'Size of the potential loss', points: financeScore, max: 30 },
        { label: policy ? `Partly covered by ${policy.name}` : `No policy on record for ${finding.category}`, points: coverScore, max: 25 }
      ]
    };
  }

  // Illustrative band around the point estimate, rounded to clean figures, to show the number
  // is a range not a promise.
  function rangeFor(amount) {
    return {
      low: Math.floor((amount * 0.7) / 5000) * 5000,
      high: Math.ceil((amount * 1.4) / 5000) * 5000
    };
  }

  // Reading a document. Each trait is matched by words an owner's own business or insurance
  // summary is likely to use, so the X-Ray fills its answers from what the document says.
  const scanRules = [
    { id: 'online-sales', test: /\bonline\b|e-?commerce|card payment|credit card|debit card|digital wallet|digital payment|point.?of.?sale|\bpos\b|web\s?store|website/ },
    { id: 'moves-goods', test: /\b(stock|inventory|goods|shipping|shipment|cargo|freight|logistics|warehouse|courier)\b/ },
    { id: 'costly-equipment', test: /\b(equipment|machinery|machine|specialised|specialized|plant|hardware|apparatus)\b/ },
    { id: 'key-supplier', test: /one main supplier|single supplier|sole supplier|key supplier|main supplier|one supplier|primary supplier|rely on (?:one|a single|our main|its)[\w\s]*supplier/ },
    { id: 'outsourced-it', test: /outsourced it|external it|it provider|it vendor|cloud provider|managed service|managed it|third.?party it|hosting provider/ },
    { id: 'employs-staff', test: /\b(employ|employee|employees|staff|workers|workforce|headcount|payroll|team of \d|\d+\s*(?:full.?time|part.?time)?\s*(?:staff|employees|workers))\b|\bwe hire\b/, not: /\bno (?:employees|staff|paid staff|full.?time staff)\b|sole proprietor|run the business on my own|without employees|one.?person business|no paid workers/ }
  ];
  const scanLabels = {
    'online-sales': 'online or card payments',
    'moves-goods': 'stock and shipping',
    'costly-equipment': 'costly equipment',
    'key-supplier': 'one main supplier',
    'outsourced-it': 'outsourced IT',
    'employs-staff': 'employs staff (WICA)'
  };
  const coverTerms = [
    { label: 'commercial property', test: /commercial property|property (?:cover|insurance|policy)/ },
    { label: 'marine cargo', test: /marine cargo|goods in transit|cargo (?:cover|insurance|policy)/ },
    { label: 'cyber', test: /cyber (?:cover|insurance|policy|liability)/ }
  ];

  // Pull an annual revenue figure out of the text and map it to a band.
  function parseRevenue(text) {
    const match = text.match(/revenue[^$0-9]{0,30}(?:s\$|sgd|\$)?\s*([\d][\d.,]*)\s*(k|thousand|m|mn|mil|million|b|bn|billion)?/i);
    if (!match) return null;
    let value = parseFloat(match[1].replace(/,/g, ''));
    const unit = (match[2] || '').toLowerCase();
    if (/^(k|thousand)/.test(unit)) value *= 1e3;
    else if (/^(m|mn|mil)/.test(unit)) value *= 1e6;
    else if (/^(b|bn|billion)/.test(unit)) value *= 1e9;
    if (!value || Number.isNaN(value)) return null;
    if (value < 250000) return 'micro';
    if (value < 1000000) return 'small';
    if (value <= 5000000) return 'mid';
    return 'large';
  }

  const form = document.getElementById('xray-form');
  const feedback = document.getElementById('xray-feedback');
  const results = document.getElementById('xray-results');
  const revenueSelect = document.getElementById('xray-revenue');
  const bufferToggle = document.getElementById('xray-buffer-toggle');
  const bufferControls = document.getElementById('xray-buffer-controls');
  const bufferInput = document.getElementById('xray-buffer');
  const scanDrop = document.getElementById('scan-drop');
  const scanFile = document.getElementById('scan-file');
  const scanSamples = document.getElementById('scan-samples');
  const scanFeedback = document.getElementById('scan-feedback');

  document.getElementById('trait-list').innerHTML = traits.map(trait => `
    <label class="checkbox trait">
      <input type="checkbox" name="trait" value="${Shield.escape(trait.id)}">
      <span class="trait-text">
        <strong>${Shield.escape(trait.label)}</strong>
        <span class="trait-hint">${Shield.escape(trait.hint)}</span>
      </span>
    </label>`).join('');

  const boxes = () => [...form.querySelectorAll('input[name="trait"]')];
  const selectedIds = () => boxes().filter(box => box.checked).map(box => box.value);
  const bandKey = () => revenueBands[revenueSelect.value] ? revenueSelect.value : 'mid';
  function bufferPercent() {
    if (!bufferToggle?.checked) return 0;
    const raw = Number(bufferInput?.value ?? 0);
    if (!Number.isFinite(raw) || raw < 0) return 0;
    return Math.min(200, Math.round(raw));
  }

  // Scale a finding's baseline estimate to the chosen revenue band and growth buffer, rounded cleanly.
  function estimate(finding) {
    const base = ShieldDemoData.gapEstimates[finding.id] ?? localEstimates[finding.id] ?? 0;
    const factor = revenueBands[bandKey()].factor * (1 + bufferPercent() / 100);
    return Math.round((base * factor) / 500) * 500;
  }

  const ownsGap = gap => gap.source === 'AI Risk X-Ray';
  const untouched = gap => gap.status === 'Open' && !gap.policyId;

  // Prefer any stored gap so a finding already linked or addressed in My Policies & Gaps
  // shows its real remaining exposure here.
  function resolveFindings(ids) {
    return traits
      .filter(trait => ids.includes(trait.id))
      .map(trait => Shield.state.gaps.find(gap => gap.id === trait.finding.id) ?? {
        ...trait.finding, evidence: trait.evidence, uncoveredAmount: estimate(trait.finding),
        status: 'Open', policyId: ''
      });
  }

  function renderScore(graded) {
    return `
      <div class="finding-score">
        <div class="finding-score-head">
          <span class="finding-score-label">Risk score</span>
          <span class="finding-score-value">${graded.total}<span>/100</span></span>
        </div>
        <div class="score-meter" role="img" aria-label="Risk score ${graded.total} out of 100">
          <div class="score-meter-fill" style="width:${graded.total}%"></div>
        </div>
        <ul class="score-factors">
          ${graded.factors.map(factor => `
            <li><span>${Shield.escape(factor.label)}</span><span class="score-points">${factor.points}<span>/${factor.max}</span></span></li>`).join('')}
        </ul>
      </div>`;
  }

  function renderFinding(finding) {
    const amount = Shield.gapExposure(finding).uncovered;
    const graded = scoreFinding(finding, amount);
    const span = rangeFor(amount);
    const info = findingInfo[finding.id];
    const source = info ? sources[info.source] : null;
    const statutory = statutoryFindings.has(finding.id);
    const badge = statutory
      ? '<span class="badge warning">Required by law</span>'
      : `<span class="badge warning">${Shield.escape(graded.priority)} priority</span>`;
    const detail = statutory
      ? '<p class="finding-statutory">Mandatory in Singapore if you employ staff. This is a legal requirement, not an optional cover.</p>'
      : renderScore(graded);
    const activeBuffer = Number(finding.growthBuffer ?? Shield.state.xray?.growthBuffer ?? 0);
    return `
      <article class="finding">
        <div class="section-row"><h3>${Shield.escape(finding.title)}</h3>${badge}</div>
        <p class="finding-meta">${Shield.escape(finding.category)}</p>
        ${detail}
        <p>${Shield.escape(finding.evidence)}</p>
        <p class="gap-exposure">Estimated amount not covered: <a class="gap-amount-link" href="../policies-gaps/policies.html?area=${encodeURIComponent(finding.category)}#gap-summary"><strong>${Shield.money(amount)}</strong></a> <span>(illustrative range ${Shield.money(span.low)} to ${Shield.money(span.high)}${activeBuffer > 0 ? ` · includes +${activeBuffer}% growth buffer` : ''})</span></p>
        ${info ? `<p class="finding-basis">${Shield.escape(info.basis)}${source ? ` <a href="${Shield.escape(source.url)}" target="_blank" rel="noopener">${Shield.escape(source.text)}</a>` : ''}</p>` : ''}
      </article>`;
  }

  function renderSources(findings) {
    const used = [...new Set(findings.map(finding => findingInfo[finding.id]?.source).filter(Boolean))];
    return `
      <details class="sources-drawer">
        <summary>Methodology, scoring &amp; sources${used.length ? ` (${used.length})` : ''}</summary>
        <div class="sources-drawer-body">
          <p class="method-note">Dollar figures are illustrative and scaled to your revenue band. The risk areas and the underinsurance view are informed by published Singapore SME data, with a source on each finding.</p>
          <p class="score-note">Each risk is scored out of 100 from how likely it is, the size of the potential loss and the gap versus your recorded policies.</p>
          ${used.length ? `
            <div class="sources">
              <h3>Where these estimates come from</h3>
              <ul>
                ${used.map(key => `<li><a href="${Shield.escape(sources[key].url)}" target="_blank" rel="noopener">${Shield.escape(sources[key].text)}</a> <span class="sources-blurb">${Shield.escape(sources[key].blurb)}</span></li>`).join('')}
              </ul>
              <p class="sources-note">Dollar figures are illustrative modelled estimates, not quotes or guarantees.</p>
            </div>` : ''}
        </div>
      </details>`;
  }

  // Build a self-contained one-page summary an owner can save as PDF and send a broker.
  // Read-only: it reads the current findings and state, and writes nothing to the gap records.
  function buildReportSheet(findings) {
    const profile = Shield.state.profile;
    const band = revenueBands[Shield.state.xray?.revenue] ?? revenueBands[bandKey()];
    const growthPct = Number(Shield.state.xray?.growthBuffer ?? bufferPercent());
    const when = Shield.date(Shield.state.xray?.date ?? ShieldDemoData.dateFromToday());
    const total = findings.reduce((sum, finding) => sum + Shield.gapExposure(finding).uncovered, 0);
    const areas = new Set(findings.map(finding => finding.category));
    const used = [...new Set(findings.map(finding => findingInfo[finding.id]?.source).filter(Boolean))];

    const rows = findings.map(finding => {
      const amount = Shield.gapExposure(finding).uncovered;
      const graded = scoreFinding(finding, amount);
      const span = rangeFor(amount);
      const info = findingInfo[finding.id];
      const statutory = statutoryFindings.has(finding.id);
      const priorityCell = statutory
        ? '<span class="report-badge report-required">Required</span>'
        : `<span class="report-badge report-${graded.priority.toLowerCase()}">${Shield.escape(graded.priority)}</span>`;
      const scoreCell = statutory ? 'By law' : `${graded.total}<span>/100</span>`;
      return `
        <tr>
          <td>
            <strong>${Shield.escape(finding.title)}</strong>
            <span class="report-cat">${Shield.escape(finding.category)}</span>
            ${info ? `<span class="report-basis">${Shield.escape(info.basis)}</span>` : ''}
          </td>
          <td class="report-center">${priorityCell}</td>
          <td class="report-center report-score">${scoreCell}</td>
          <td class="report-amount">${Shield.money(amount)}<span>range ${Shield.money(span.low)} to ${Shield.money(span.high)}</span></td>
        </tr>`;
    }).join('');

    return `
      <div class="report-head">
        <div>
          <p class="report-kicker">AI Risk X-Ray summary</p>
          <p class="report-name">${Shield.escape(profile.name)}</p>
          <p class="report-sub">Revenue band ${Shield.escape(band.label)}${growthPct > 0 ? ` &middot; +${growthPct}% growth buffer` : ''} &middot; Prepared ${when}</p>
        </div>
        <p class="report-brand">SME Shield AI</p>
      </div>
      <p class="report-intro">This one-page summary turns how ${Shield.escape(profile.name)} operates into a plain-language view of where it may be underinsured. Share it with a broker or insurer to start the conversation. Every figure is illustrative.</p>
      <div class="report-headline">
        <span class="report-headline-label">Total potential coverage gap</span>
        <strong>${Shield.money(total)}</strong>
        <span class="report-headline-sub">${findings.length} potential ${findings.length === 1 ? 'gap' : 'gaps'} across ${areas.size} risk ${areas.size === 1 ? 'area' : 'areas'}</span>
      </div>
      <table class="report-table">
        <thead>
          <tr><th>Risk and what the figure represents</th><th class="report-center">Priority</th><th class="report-center">Score</th><th>Estimated uncovered</th></tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="report-notes">
        <p><strong>How these are scored.</strong> Each risk is scored out of 100 from how likely it is for a business like yours, the size of the potential loss, and the gap against your recorded policies.</p>
        <p><strong>Where the estimates come from.</strong> ${used.length ? used.map(key => Shield.escape(sources[key].text)).join(', ') + '. ' : ''}Dollar figures are illustrative modelled estimates scaled to your revenue band, not quotes or guarantees.</p>
      </div>
      <p class="report-foot">Generated by SME Shield AI &middot; ${when} &middot; Illustrative only, not financial advice.</p>`;
  }

  let reportMount;
  function openReport() {
    const findings = resolveFindings(lastRenderedIds);
    if (!findings.length) return;
    if (!reportMount) {
      reportMount = document.createElement('div');
      reportMount.className = 'report-sheet';
      document.body.appendChild(reportMount);
    }
    reportMount.innerHTML = buildReportSheet(findings);
    window.print();
  }

  let lastRenderedIds = [];
  let lastFindings = [];
  let activeSlide = 0;

  function renderFindingsCarousel(findings) {
    if (activeSlide >= findings.length) activeSlide = 0;
    const multiple = findings.length > 1;
    return `
      <div class="findings-carousel" role="region" aria-roledescription="carousel" aria-label="Flagged coverage risks">
        <div class="carousel-head">
          <p class="carousel-counter" data-carousel-counter>Risk <strong>${activeSlide + 1}</strong> of ${findings.length}</p>
          ${multiple ? `
            <div class="carousel-controls">
              <button type="button" class="secondary carousel-btn" data-carousel-prev aria-label="Previous risk">&larr; Prev</button>
              <button type="button" class="secondary carousel-btn" data-carousel-next aria-label="Next risk">Next &rarr;</button>
            </div>` : ''}
        </div>
        ${multiple ? `
          <div class="carousel-pills" role="tablist" aria-label="Choose a flagged risk to inspect">
            ${findings.map((finding, index) => `
              <button type="button" role="tab" class="carousel-pill" data-carousel-index="${index}" aria-selected="${index === activeSlide}">${index + 1}. ${Shield.escape(finding.title)}</button>`).join('')}
          </div>` : ''}
        <div class="carousel-viewport">
          ${findings.map((finding, index) => `
            <div class="carousel-slide" data-carousel-slide="${index}"${index === activeSlide ? '' : ' hidden'}>
              ${renderFinding(finding)}
            </div>`).join('')}
        </div>
      </div>`;
  }

  function showSlide(nextIndex) {
    const count = lastFindings.length;
    if (count < 2) return;
    activeSlide = ((nextIndex % count) + count) % count;
    const counter = results.querySelector('[data-carousel-counter]');
    if (counter) counter.innerHTML = `Risk <strong>${activeSlide + 1}</strong> of ${count}`;
    results.querySelectorAll('[data-carousel-slide]').forEach(slide => {
      slide.hidden = Number(slide.dataset.carouselSlide) !== activeSlide;
    });
    results.querySelectorAll('[data-carousel-index]').forEach(pill => {
      pill.setAttribute('aria-selected', String(Number(pill.dataset.carouselIndex) === activeSlide));
    });
  }

  function renderResults(ids) {
    const findings = resolveFindings(ids);
    lastRenderedIds = findings.length ? ids : [];
    lastFindings = findings;
    if (!findings.length) {
      activeSlide = 0;
      results.innerHTML = `<h2>Your risk picture</h2>
        <p class="empty-state">Tell us how your business runs, then run the X-Ray to see where you may be exposed.</p>`;
      return;
    }

    const band = revenueBands[Shield.state.xray?.revenue] ?? revenueBands[bandKey()];
    const growthPct = Number(Shield.state.xray?.growthBuffer ?? bufferPercent());
    const when = Shield.date(Shield.state.xray?.date ?? ShieldDemoData.dateFromToday());
    const areas = new Set(findings.map(finding => finding.category));
    results.innerHTML = `<h2>Your risk picture</h2>
      <p class="risk-meta">Based on what you told us · revenue ${Shield.escape(band.label)}${growthPct > 0 ? ` · +${growthPct}% growth buffer` : ''} · ${when}</p>
      <div class="report-actions">
        <button type="button" class="secondary" data-action="report">Download one-page summary</button>
        <span class="report-actions-hint">Opens your print dialog. Save as PDF to send a broker or insurer.</span>
      </div>
      ${Shield.renderGapChart(findings, { heading: 'Total potential coverage gap', graphHref: '../policies-gaps/policies.html' })}
      <p class="risk-summary">We flagged <strong>${findings.length}</strong> potential ${findings.length === 1 ? 'gap' : 'gaps'} across <strong>${areas.size}</strong> risk ${areas.size === 1 ? 'area' : 'areas'}, sized to your revenue band. They are illustrative prompts to check with an adviser or insurer before you rely on any cover.</p>
      ${renderFindingsCarousel(findings)}
      ${renderSources(findings)}
      <a class="xray-footer-link" href="../policies-gaps/policies.html#gap-summary">View the full gap breakdown in My policies &amp; gaps</a>`;
  }

  function runXray(ids) {
    const date = ShieldDemoData.dateFromToday();
    const band = bandKey();
    const growthPct = bufferPercent();
    Shield.state.xray = { date, traits: ids, revenue: band, growthBuffer: growthPct };

    const xrayIds = new Set(traits.map(trait => trait.finding.id));
    const selectedFindingIds = new Set(
      traits.filter(trait => ids.includes(trait.id)).map(trait => trait.finding.id)
    );

    // Drop X-Ray findings the owner has deselected, but only while nothing else has acted on
    // them, so the X-Ray page and My Policies & Gaps can never drift apart.
    Shield.state.gaps = Shield.state.gaps.filter(gap => {
      if (!ownsGap(gap) || !xrayIds.has(gap.id)) return true;
      if (selectedFindingIds.has(gap.id)) return true;
      return !untouched(gap);
    });

    // Add or re-estimate the selected findings. Severity is scored from the inputs. Leave any
    // gap another feature has linked or addressed exactly as it is.
    for (const trait of traits) {
      if (!ids.includes(trait.id)) continue;
      const amount = estimate(trait.finding);
      const graded = scoreFinding(trait.finding, amount);
      // A statutory finding is a legal requirement, so it always carries High severity.
      const severity = statutoryFindings.has(trait.finding.id) ? 'High' : graded.priority;
      const existing = Shield.state.gaps.find(gap => gap.id === trait.finding.id);
      if (existing) {
        if (ownsGap(existing) && untouched(existing)) {
          existing.uncoveredAmount = amount;
          existing.growthBuffer = growthPct;
          existing.evidence = trait.evidence;
          existing.severity = severity;
        }
        continue;
      }
      Shield.state.gaps.push({
        id: trait.finding.id, category: trait.finding.category, title: trait.finding.title,
        severity, evidence: trait.evidence, uncoveredAmount: amount, growthBuffer: growthPct,
        source: 'AI Risk X-Ray', status: 'Open', policyId: '',
        history: [{ date, message: 'Flagged by AI Risk X-Ray' }]
      });
    }

    Shield.save();
    feedback.textContent = ids.length
      ? `Risk picture updated from ${ids.length} ${ids.length === 1 ? 'answer' : 'answers'} at revenue ${revenueBands[band].label}${growthPct > 0 ? ` (+${growthPct}% growth buffer)` : ''}.`
      : 'No business traits selected, so there are no new risks to flag.';
    renderResults(ids);
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    runXray(selectedIds());
  });

  results.addEventListener('click', event => {
    if (event.target.closest('[data-action="report"]')) {
      openReport();
      return;
    }
    if (event.target.closest('[data-carousel-prev]')) {
      showSlide(activeSlide - 1);
      return;
    }
    if (event.target.closest('[data-carousel-next]')) {
      showSlide(activeSlide + 1);
      return;
    }
    const pill = event.target.closest('[data-carousel-index]');
    if (pill) showSlide(Number(pill.dataset.carouselIndex));
  });

  results.addEventListener('keydown', event => {
    if (!event.target.closest('.findings-carousel')) return;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      showSlide(activeSlide - 1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      showSlide(activeSlide + 1);
    }
  });

  // Fill the form from text read out of a document, then run the X-Ray.
  function applyScan(rawText) {
    const text = rawText.toLowerCase();
    const detected = scanRules.filter(rule => rule.test.test(text) && !(rule.not && rule.not.test(text))).map(rule => rule.id);
    const band = parseRevenue(text);
    if (!detected.length && !band) {
      scanFeedback.textContent = 'We read the document but could not match it to the questions. Tick the boxes below instead.';
      return;
    }
    if (band) revenueSelect.value = band;
    const chosen = new Set(detected);
    for (const box of boxes()) box.checked = chosen.has(box.value);

    const parts = [];
    if (detected.length) parts.push(detected.map(id => scanLabels[id]).join(', '));
    if (band) parts.push(`revenue ${revenueBands[band].label}`);
    const cover = coverTerms.filter(term => term.test.test(text)).map(term => term.label);
    let message = `Read from your document: ${parts.join('; ')}.`;
    if (cover.length) message += ` Existing cover noted: ${cover.join(', ')}.`;
    message += detected.length ? ' Adjust anything below if needed. Your X-Ray is shown on the right.' : ' Tick what applies below, then run the X-Ray.';
    scanFeedback.textContent = message;

    if (detected.length) form.requestSubmit();
  }

  async function handleScan(file) {
    if (!file) return;
    if (file.type ? !/pdf/i.test(file.type) : !/\.pdf$/i.test(file.name)) {
      scanFeedback.textContent = 'Please choose a PDF document.';
      return;
    }
    scanFeedback.textContent = 'Reading your document in this browser…';
    try {
      const result = await SHIELD_PDF.readFile(file);
      if (SHIELD_PDF.looksScanned(result)) {
        scanFeedback.textContent = 'That looks like a scanned image with no text layer. Try a PDF with selectable text, or tick the boxes below.';
        return;
      }
      applyScan(result.text);
    } catch (err) {
      scanFeedback.textContent = err.message || 'We could not read that document. Tick the boxes below instead.';
    }
  }

  if (scanDrop) {
    for (const event of ['dragover', 'dragenter']) {
      scanDrop.addEventListener(event, e => { e.preventDefault(); scanDrop.classList.add('is-drag'); });
    }
    for (const event of ['dragleave', 'dragend', 'drop']) {
      scanDrop.addEventListener(event, e => { e.preventDefault(); scanDrop.classList.remove('is-drag'); });
    }
    scanDrop.addEventListener('drop', e => {
      const file = e.dataTransfer?.files?.[0];
      if (file) handleScan(file);
    });
    scanFile.addEventListener('change', () => { if (scanFile.files[0]) handleScan(scanFile.files[0]); });

    // Offer a button per bundled sample document so the ingestion can be shown with one click.
    const samples = Array.isArray(window.SHIELD_SAMPLES) ? window.SHIELD_SAMPLES : [];
    if (scanSamples && samples.length) {
      scanSamples.innerHTML = samples.map(sample =>
        `<button type="button" class="scan-sample" data-sample="${Shield.escape(sample.key)}">${Shield.escape(sample.label)}</button>`).join('');
      scanSamples.addEventListener('click', async event => {
        const button = event.target.closest('[data-sample]');
        if (!button) return;
        const sample = samples.find(item => item.key === button.dataset.sample);
        if (!sample) return;
        scanFeedback.textContent = `Loading the ${sample.label.toLowerCase()} sample…`;
        try {
          const blob = await (await fetch(sample.data)).blob();
          handleScan(new File([blob], sample.file, { type: 'application/pdf' }));
        } catch (err) {
          scanFeedback.textContent = err.message || 'The sample document could not be loaded.';
        }
      });
    }
  }

  for (const button of document.querySelectorAll('[data-preset]')) {
    button.addEventListener('click', () => {
      const chosen = new Set(presets[button.dataset.preset] ?? []);
      for (const box of boxes()) box.checked = chosen.has(box.value);
      form.requestSubmit();
    });
  }

  // Re-size the figures live when the owner states a different revenue or growth buffer, if a picture is showing.
  revenueSelect.addEventListener('change', () => {
    if (selectedIds().length) form.requestSubmit();
  });

  if (bufferToggle && bufferControls && bufferInput) {
    bufferToggle.addEventListener('change', () => {
      bufferControls.hidden = !bufferToggle.checked;
      if (selectedIds().length) form.requestSubmit();
    });
    bufferInput.addEventListener('input', () => {
      if (bufferToggle.checked && selectedIds().length) form.requestSubmit();
    });
    for (const presetBtn of document.querySelectorAll('[data-buffer-preset]')) {
      presetBtn.addEventListener('click', () => {
        bufferToggle.checked = true;
        bufferControls.hidden = false;
        bufferInput.value = presetBtn.dataset.bufferPreset;
        if (selectedIds().length) form.requestSubmit();
      });
    }
  }

  // Restore the last run, including older saved state that used a single scenario.
  const savedBand = Shield.state.xray?.revenue;
  if (savedBand && revenueBands[savedBand]) revenueSelect.value = savedBand;
  const savedBuffer = Number(Shield.state.xray?.growthBuffer ?? 0);
  if (savedBuffer > 0 && bufferToggle && bufferControls && bufferInput) {
    bufferToggle.checked = true;
    bufferControls.hidden = false;
    bufferInput.value = String(savedBuffer);
  }

  let saved = Shield.state.xray?.traits;
  const legacy = Shield.state.xray?.scenario;
  if (!saved && legacy && presets[legacy]) saved = presets[legacy];
  if (Array.isArray(saved) && saved.length) {
    const chosen = new Set(saved);
    for (const box of boxes()) box.checked = chosen.has(box.value);
    renderResults(saved);
  } else {
    renderResults([]);
  }
})();
