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
    { id: 'moves-goods', test: /\b(stock|inventor(?:y|ies)|goods|shipping|shipment|cargo|freight|logistics|warehouse|courier)\b/ },
    { id: 'costly-equipment', test: /\b(equipment|machinery|machine|specialised|specialized|plant|hardware|apparatus|fixed assets|motor vehicles)\b|property,? plant and equipment/ },
    { id: 'key-supplier', test: /one main supplier|single supplier|sole supplier|key supplier|main supplier|one supplier|primary supplier|rely on (?:one|a single|our main|its)[\w\s]*supplier/ },
    { id: 'outsourced-it', test: /outsourced it|external it|it provider|it vendor|cloud provider|managed service|managed it|third.?party it|hosting provider/ },
    { id: 'employs-staff', test: /\b(employ|employee|employees|staff|workers|workforce|headcount|payroll|team of \d|(?<![\d,.])\d+\s*(?:full.?time|part.?time)?\s*(?:staff|employees|workers))\b|\bwe hire\b/, not: /\bno (?:employees|staff|paid staff|full.?time staff)\b|sole proprietor|run the business on my own|without employees|one.?person business|no paid workers/ }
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

  const revenuePattern = /(?:revenue|turnover|total income)[^$0-9]{0,30}(?:s\$|sgd|\$)?\s*([\d][\d.,]*)\s*(thousand|k|million|mil|mn|m|billion|bn|b)?/i;

  // Find where a rule matched in the document and keep the sentence around it, so the report
  // can show the owner the exact words behind each answer. Long lines are trimmed to a window
  // around the match at word boundaries. When a phrase appears more than once, prefer a line
  // where the owner speaks about the business ("we", "our") over a heading or company name.
  function quoteAround(rawText, pattern) {
    const flat = rawText.replace(/\s+/g, ' ').trim();
    const finder = new RegExp(pattern.source, 'gi');
    let best = null;
    for (let found = finder.exec(flat); found; found = finder.exec(flat)) {
      if (!found[0]) { finder.lastIndex += 1; continue; }
      const quote = quoteAt(flat, found.index, found[0].trimEnd());
      const score = /\b(?:we|our|us|i|my)\b/i.test(quote.before + quote.after) ? 1 : 0;
      if (!best || score > best.score) best = { score, quote };
      if (score) break;
    }
    return best?.quote ?? null;
  }

  function quoteAt(flat, start, text) {
    const reach = 90;
    const end = start + text.length;

    const head = flat.slice(Math.max(0, start - reach), start);
    const stop = Math.max(head.lastIndexOf('. '), head.lastIndexOf('? '), head.lastIndexOf('! '));
    let before;
    if (stop >= 0) before = head.slice(stop + 2);
    else if (start > reach) before = '…' + head.replace(/^\S*\s/, '');
    else before = head;

    const tail = flat.slice(end, end + reach);
    const close = tail.search(/[.!?](?:\s|$)/);
    let after;
    if (close >= 0) after = tail.slice(0, close + 1);
    else if (end + reach < flat.length) after = tail.replace(/\s\S*$/, '') + '…';
    else after = tail;

    return { before, match: text, after };
  }

  // Pull an annual revenue figure out of the text and map it to a band.
  function parseRevenue(text) {
    const match = text.match(revenuePattern);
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
  const bufferSelect = document.getElementById('xray-buffer');
  const scanDrop = document.getElementById('scan-drop');
  const scanFile = document.getElementById('scan-file');
  const scanSamples = document.getElementById('scan-samples');
  const scanFeedback = document.getElementById('scan-feedback');

  // The page shows one full-width view at a time: the input screen, or the report.
  const mainEl = document.getElementById('main-content');
  const inputTitle = document.getElementById('xray-input-title');
  const backButton = document.getElementById('xray-back');
  const scrollBehavior = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  function setMode(mode) {
    if (!mainEl) return;
    mainEl.classList.toggle('xray-mode-report', mode === 'report');
    mainEl.classList.toggle('xray-mode-input', mode === 'input');
  }
  // Moving between views on purpose takes the owner to the top of the new view and puts
  // keyboard and screen reader focus on its heading, so focus never sits on a hidden button.
  function showView(mode) {
    setMode(mode);
    const heading = mode === 'report' ? document.getElementById('xray-report-title') : inputTitle;
    heading?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: scrollBehavior() });
  }

  // What the last document read found. It lives in the X-Ray's own state, never on a gap, so
  // the report can say where its answers came from. A hand edit to any answer clears it.
  let scanSource = Shield.state.xray?.source ?? null;

  // The document behind a report can be opened from it. Samples ship with the page, so they
  // can always be reopened. A file the owner chose is held in memory for this visit only and
  // is never stored or uploaded, so after a reload its name shows without a link.
  const samples = Array.isArray(window.SHIELD_SAMPLES) ? window.SHIELD_SAMPLES : [];
  const documentUrls = new Map();
  function documentUrl(name) {
    if (!name) return null;
    if (documentUrls.has(name)) return documentUrls.get(name);
    const sample = samples.find(item => item.file === name);
    if (!sample) return null;
    const bytes = Uint8Array.from(atob(sample.data.split(',')[1]), char => char.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    documentUrls.set(name, url);
    return url;
  }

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

  // Room for growth adds headroom on top of today's figures, so cover bought now still fits
  // a business that is bigger by renewal. It is kept in the X-Ray's own state, never on a gap.
  const growthSteps = [0, 10, 25, 50];
  const toGrowth = value => growthSteps.includes(Number(value)) ? Number(value) : 0;
  const growthKey = () => toGrowth(bufferSelect?.value);
  const savedGrowth = () => toGrowth(Shield.state.xray?.growthBuffer);

  // Scale a finding's baseline estimate to the revenue band and growth headroom, rounded to a
  // clean figure.
  function estimate(finding) {
    const base = ShieldDemoData.gapEstimates[finding.id] ?? localEstimates[finding.id] ?? 0;
    const factor = revenueBands[bandKey()].factor * (1 + growthKey() / 100);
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
      ? '<p class="finding-statutory">Employers in Singapore must hold this cover under the Work Injury Compensation Act, so it sits outside the risk score.</p>'
      : renderScore(graded);
    return `
      <article class="finding">
        <div class="section-row"><h3>${Shield.escape(finding.title)}</h3>${badge}</div>
        <p class="finding-meta">${Shield.escape(finding.category)}</p>
        ${detail}
        <p>${Shield.escape(finding.evidence)}</p>
        <p class="gap-exposure">Estimated amount not covered: <a class="gap-amount-link" href="../policies-gaps/policies.html?area=${encodeURIComponent(finding.category)}#gap-summary"><strong>${Shield.money(amount)}</strong></a> <span>(illustrative range ${Shield.money(span.low)} to ${Shield.money(span.high)})</span></p>
        ${info ? `<p class="finding-basis">${Shield.escape(info.basis)}${source ? ` <a href="${Shield.escape(source.url)}" target="_blank" rel="noopener">${Shield.escape(source.text)}</a>` : ''}</p>` : ''}
      </article>`;
  }

  function renderSources(findings) {
    const used = [...new Set(findings.map(finding => findingInfo[finding.id]?.source).filter(Boolean))];
    if (!used.length) return '';
    return `
      <div class="sources">
        <h3>Where these estimates come from</h3>
        <ul>
          ${used.map(key => `<li><a href="${Shield.escape(sources[key].url)}" target="_blank" rel="noopener">${Shield.escape(sources[key].text)}</a> <span class="sources-blurb">${Shield.escape(sources[key].blurb)}</span></li>`).join('')}
        </ul>
        <p class="sources-note">Dollar figures are illustrative modelled estimates. Confirm them with an insurer before you rely on any cover.</p>
      </div>`;
  }

  // Build a self-contained one-page summary an owner can save as PDF and send a broker.
  // Read-only: it reads the current findings and state, and writes nothing to the gap records.
  function buildReportSheet(findings) {
    const profile = Shield.state.profile;
    const band = revenueBands[Shield.state.xray?.revenue] ?? revenueBands[bandKey()];
    const when = Shield.date(Shield.state.xray?.date ?? ShieldDemoData.dateFromToday());
    const total = findings.reduce((sum, finding) => sum + Shield.gapExposure(finding).uncovered, 0);
    const areas = new Set(findings.map(finding => finding.category));
    const used = [...new Set(findings.map(finding => findingInfo[finding.id]?.source).filter(Boolean))];
    const readFrom = Shield.state.xray?.source?.file;
    const growth = savedGrowth();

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
          <p class="report-sub">Revenue band ${Shield.escape(band.label)}${growth ? ` &middot; ${growth}% room for growth` : ''} &middot; Prepared ${when}${readFrom ? ` &middot; Read from ${Shield.escape(readFrom)}` : ''}</p>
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
        <p><strong>Where the estimates come from.</strong> ${used.length ? used.map(key => Shield.escape(sources[key].text)).join(', ') + '. ' : ''}Dollar figures are illustrative modelled estimates scaled to your revenue band${growth ? `, with ${growth}% added for growth` : ''}. Confirm them with an insurer before you rely on any cover.</p>
      </div>
      <p class="report-foot">Generated by SME Shield AI &middot; ${when} &middot; Illustrative only and does not constitute financial advice.</p>`;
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

  function renderResults(ids) {
    const findings = resolveFindings(ids);
    lastRenderedIds = findings.length ? ids : [];
    if (!findings.length) {
      results.innerHTML = '';
      if (backButton) backButton.hidden = true;
      setMode('input');
      return;
    }

    const band = revenueBands[Shield.state.xray?.revenue] ?? revenueBands[bandKey()];
    const when = Shield.date(Shield.state.xray?.date ?? ShieldDemoData.dateFromToday());
    const areas = new Set(findings.map(finding => finding.category));
    const total = findings.reduce((sum, finding) => sum + Shield.gapExposure(finding).uncovered, 0);
    const growth = savedGrowth();
    const source = Shield.state.xray?.source;
    const docUrl = source ? documentUrl(source.file) : null;
    const docName = docUrl
      ? `<a class="xray-doc-link" href="${Shield.escape(docUrl)}" target="_blank" rel="noopener" title="Open this document in a new tab">${Shield.escape(source?.file)}</a>`
      : `<strong>${Shield.escape(source?.file ?? '')}</strong>`;
    const sourceLine = source
      ? `<p class="xray-source">Read from ${docName}: ${Shield.escape(source.found)}.${source.cover?.length ? ` Existing cover noted: ${Shield.escape(source.cover.join(', '))}.` : ''}</p>`
      : '';
    const quotes = Array.isArray(source?.evidence) ? source.evidence : [];
    const evidenceBlock = quotes.length
      ? `<details class="xray-evidence">
          <summary>See the lines in your document behind each answer</summary>
          <ul>
            ${quotes.map(item => `
              <li>
                <span class="xray-evidence-label">${Shield.escape(item.label)}</span>
                <q>${Shield.escape(item.before)}<mark>${Shield.escape(item.match)}</mark>${Shield.escape(item.after)}</q>
              </li>`).join('')}
          </ul>
        </details>`
      : '';
    results.innerHTML = `<button type="button" class="xray-back-link" data-action="edit"><span aria-hidden="true">&larr;</span> Edit answers</button>
      <div class="xray-report-head">
        <div class="xray-report-title">
          <h2 id="xray-report-title" tabindex="-1">Your risk picture</h2>
          <p class="risk-meta">${source ? 'Based on your document' : 'Based on what you told us'} · revenue ${Shield.escape(band.label)}${growth ? ` · ${growth}% room for growth` : ''} · ${when}</p>
          ${sourceLine}
        </div>
        <div class="xray-report-tools">
          <div class="report-actions">
            <button type="button" class="secondary" data-action="report">Download one-page summary</button>
          </div>
          <p class="report-actions-hint">Download opens your print dialog, where you can save a PDF for a broker or insurer.</p>
        </div>
      </div>
      ${evidenceBlock}
      ${Shield.renderGapChart(findings, { heading: 'Total potential coverage gap', graphHref: '../policies-gaps/policies.html' })}
      <p class="risk-summary">We flagged <strong>${findings.length}</strong> potential ${findings.length === 1 ? 'gap' : 'gaps'} across <strong>${areas.size}</strong> risk ${areas.size === 1 ? 'area' : 'areas'}, sized to your revenue band. They are illustrative prompts to check with an adviser or insurer before you rely on any cover.</p>
      <p class="method-note">Each risk is scored out of 100 from how likely it is for a business like yours, the size of the potential loss and the gap against your recorded policies. Dollar figures are illustrative and scaled to your revenue band${growth ? `, with ${growth}% added for growth` : ''}, and each finding cites the published Singapore SME data behind it.</p>
      <div class="finding-grid" data-count="${findings.length}">${findings.map(renderFinding).join('')}</div>
      ${renderSources(findings)}
      <div class="xray-next">
        <div class="xray-next-copy">
          <h3>Cover these gaps</h3>
          <p>Insurance options puts together a bundle of plans for the ${findings.length === 1 ? 'gap' : `${findings.length} gaps`} found here, ${Shield.money(total)} in all, and shows how much of it each plan covers. You can swap plans before checkout.</p>
        </div>
        <div class="xray-next-actions">
          <a class="button" href="../insurance-options/index.html#custom-bundle-panel">See your recommended bundle</a>
          <a href="../policies-gaps/policies.html#gap-summary">View the full gap breakdown</a>
        </div>
      </div>`;
    if (backButton) backButton.hidden = false;
    setMode('report');
  }

  function runXray(ids) {
    const date = ShieldDemoData.dateFromToday();
    const band = bandKey();
    const growth = growthKey();
    Shield.state.xray = {
      date, traits: ids, revenue: band, growthBuffer: growth,
      // Running the X-Ray is the reassessment Overview and Reviews & alerts ask for after a
      // major business change, so every major change on record counts as reviewed.
      reviewedChanges: (Shield.state.changes ?? []).filter(change => change.major).map(change => change.id),
      ...(scanSource ? { source: scanSource } : {})
    };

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
          existing.evidence = trait.evidence;
          existing.severity = severity;
        }
        continue;
      }
      Shield.state.gaps.push({
        id: trait.finding.id, category: trait.finding.category, title: trait.finding.title,
        severity, evidence: trait.evidence, uncoveredAmount: amount,
        source: 'AI Risk X-Ray', status: 'Open', policyId: '',
        history: [{ date, message: 'Flagged by AI Risk X-Ray' }]
      });
    }

    Shield.save();
    feedback.textContent = ids.length
      ? `Risk picture updated from ${ids.length} ${ids.length === 1 ? 'answer' : 'answers'} at revenue ${revenueBands[band].label}${growth ? ` with ${growth}% room for growth` : ''}.`
      : 'No business traits selected, so there are no new risks to flag.';
    renderResults(ids);
    if (ids.length) showView('report');
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    runXray(selectedIds());
  });

  // A hand edit means the answers no longer come straight from the document. Answers filled
  // in by the reader are set in code, which fires no change event, so they keep the source.
  // Room for growth is the owner's plan, never read from the document, so it keeps the source.
  form.addEventListener('change', event => {
    if (event.target === bufferSelect) return;
    scanSource = null;
  });

  results.addEventListener('click', event => {
    if (event.target.closest('[data-action="report"]')) openReport();
    if (event.target.closest('[data-action="edit"]')) showView('input');
  });

  // Go back to the report on screen without re-running, putting the answers back the way
  // they were for it so the form and the report never disagree.
  backButton?.addEventListener('click', () => {
    const chosen = new Set(lastRenderedIds);
    for (const box of boxes()) box.checked = chosen.has(box.value);
    const savedBand = Shield.state.xray?.revenue;
    if (savedBand && revenueBands[savedBand]) revenueSelect.value = savedBand;
    if (bufferSelect) bufferSelect.value = String(savedGrowth());
    scanSource = Shield.state.xray?.source ?? null;
    showView('report');
  });

  // Fill the form from text read out of a document, then run the X-Ray.
  function applyScan(rawText, fileName) {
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
    message += detected.length ? ' Change anything below and run the X-Ray again to update your report.' : ' Tick what applies below, then run the X-Ray.';
    scanFeedback.textContent = message;

    // Keep the line behind every answer, in the order the questions appear.
    const evidence = [];
    for (const rule of scanRules) {
      if (!chosen.has(rule.id)) continue;
      const quote = quoteAround(rawText, rule.test);
      const trait = traits.find(item => item.id === rule.id);
      if (quote) evidence.push({ label: trait?.label ?? scanLabels[rule.id], ...quote });
    }
    if (band) {
      const quote = quoteAround(rawText, revenuePattern);
      if (quote) evidence.push({ label: `Annual revenue, ${revenueBands[band].label}`, ...quote });
    }
    for (const term of coverTerms) {
      if (!cover.includes(term.label)) continue;
      const quote = quoteAround(rawText, term.test);
      if (quote) evidence.push({ label: `Existing ${term.label} cover`, ...quote });
    }

    scanSource = detected.length ? { file: fileName || 'your document', found: parts.join('; '), cover, evidence } : null;
    if (detected.length) form.requestSubmit();
  }

  async function handleScan(file) {
    if (!file) return;
    if (file.type ? !/pdf/i.test(file.type) : !/\.pdf$/i.test(file.name)) {
      scanFeedback.textContent = 'Choose a PDF document to read.';
      return;
    }
    documentUrls.set(file.name, URL.createObjectURL(file));
    scanFeedback.textContent = 'Reading your document in this browser…';
    try {
      const result = await SHIELD_PDF.readFile(file);
      if (SHIELD_PDF.looksScanned(result)) {
        scanFeedback.textContent = 'That looks like a scanned image with no text layer. Try a PDF with selectable text, or tick the boxes below.';
        return;
      }
      applyScan(result.text, file.name);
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
    // Clear the input after taking the file, so choosing the same document again still reads it.
    scanFile.addEventListener('change', () => {
      const file = scanFile.files[0];
      scanFile.value = '';
      if (file) handleScan(file);
    });

    // Offer a button per bundled sample document so the ingestion can be shown with one click.
    if (scanSamples && samples.length) {
      scanSamples.innerHTML = samples.map(sample =>
        `<button type="button" class="scan-sample" data-sample="${Shield.escape(sample.key)}">${Shield.escape(sample.label)}</button>`).join('');
      // Let people open the mock financial statement in a new tab, so the sample doubles as an
      // example of the kind of document the reader accepts.
      const viewLink = document.getElementById('scan-view');
      const financials = samples.find(item => item.key === 'financials') ?? samples[0];
      if (viewLink && financials) {
        viewLink.href = documentUrl(financials.file);
        viewLink.hidden = false;
      }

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

  // Revenue lives on the input screen with the other answers, so a change there waits for the
  // owner to run the X-Ray instead of jumping to the report mid-edit.

  // Restore the last run, including older saved state that used a single scenario.
  const savedBand = Shield.state.xray?.revenue;
  if (savedBand && revenueBands[savedBand]) revenueSelect.value = savedBand;
  if (bufferSelect) bufferSelect.value = String(savedGrowth());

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
