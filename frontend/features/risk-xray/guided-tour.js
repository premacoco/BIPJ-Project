// A short guided tour of the Risk X-Ray for first-time owners. It runs a sample document, then
// walks through the report one part at a time, pointing at each part on the page. It only reads
// and clicks the page's own controls, so it never writes anything the X-Ray would not write
// itself. Open it with the "Take the tour" button, or by adding ?tour to the page address.
(() => {
  const main = document.getElementById('main-content');
  const startButton = document.getElementById('xray-tour-start');
  if (!main) return;

  const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const inReport = () => main.classList.contains('xray-mode-report');

  async function waitFor(test, timeout = 8000) {
    const until = performance.now() + timeout;
    while (performance.now() < until) {
      if (test()) return true;
      await wait(120);
    }
    return false;
  }

  // Both views live on one page, so each step first makes sure the right view is showing.
  async function showInput() {
    if (!inReport()) return;
    main.querySelector('[data-action="edit"]')?.click();
    await waitFor(() => !inReport(), 1500);
  }
  async function showReport() {
    if (inReport()) return;
    const back = document.getElementById('xray-back');
    if (back && !back.hidden) {
      back.click();
      await waitFor(inReport, 1500);
    }
  }
  async function runRetailerSample() {
    const chip = document.querySelector('#scan-samples [data-sample="retailer"]')
      ?? document.querySelector('#scan-samples [data-sample]');
    if (!chip) return false;
    await showInput();
    document.getElementById('xray-results').innerHTML = '';
    chip.click();
    return waitFor(() => inReport() && document.querySelector('.xray-evidence'));
  }

  const firstScoredFinding = () =>
    [...document.querySelectorAll('.finding-grid .finding')].find(card => card.querySelector('.finding-score'));
  const statutoryFinding = () =>
    document.querySelector('.finding-statutory')?.closest('.finding');

  const steps = [
    {
      view: 'input',
      target: () => document.querySelector('.xray-scan'),
      title: 'Start from what you already have',
      body: 'Drop in a business profile, financial statement or insurance schedule. The X-Ray reads it in your browser and fills in the answers for you. Nothing is uploaded.'
    },
    {
      view: 'input',
      target: () => document.getElementById('xray-buffer')?.closest('.xray-field'),
      title: 'Plan for where you are heading',
      body: 'Expecting to grow this year? Add room for growth and every figure is sized for the business you will be at renewal, so today\'s cover does not fall short.'
    },
    {
      view: 'input',
      target: () => document.getElementById('scan-samples'),
      title: 'Try it with a sample',
      body: 'Meridian Goods is a fictional retailer with S$3.2 million in revenue and 18 staff. Choose Next to read its business summary.',
      nextLabel: 'Read the sample'
    },
    {
      view: 'report',
      prepare: async () => {
        if (!document.querySelector('.xray-evidence')) await runRetailerSample();
        const details = document.querySelector('.xray-evidence');
        if (details) details.open = true;
      },
      target: () => {
        const details = document.querySelector('.xray-evidence');
        if (!details) return null;
        const items = [...details.querySelectorAll('li')];
        const staff = items.find(li => /employ staff/i.test(li.textContent));
        return [details.querySelector('summary'), staff ?? items[Math.min(2, items.length - 1)]];
      },
      title: 'Every answer shows where it came from',
      body: 'The report quotes the line in the document behind each answer, with the matched words highlighted. If something is wrong, Edit answers lets you correct it.'
    },
    {
      view: 'report',
      prepare: async () => {
        const details = document.querySelector('.xray-evidence');
        if (details) details.open = false;
      },
      target: () => document.querySelector('#xray-results .gap-chart'),
      title: 'Your total gap at a glance',
      body: 'This is the estimated loss your current policies would not pay for, split by risk area. Select an amount to see those gaps in My policies & gaps.'
    },
    {
      view: 'report',
      target: firstScoredFinding,
      title: 'Each risk in plain language',
      body: 'Every finding is scored out of 100 from how likely it is for a business like yours, how large the loss could be and how much of it your policies already cover.'
    },
    {
      view: 'report',
      target: statutoryFinding,
      title: 'What the law requires',
      body: 'Singapore employers must hold work injury cover. The X-Ray flags it whenever your business employs staff, and it is never scored down.'
    },
    {
      view: 'report',
      target: () => document.querySelector('#xray-results [data-action="report"]')?.closest('.xray-report-tools'),
      title: 'Take it to a broker',
      body: 'Download a one-page summary with every gap, its score and its estimate, ready to send to a broker or insurer.'
    },
    {
      view: 'report',
      target: () => document.querySelector('.xray-next'),
      title: 'Close the gaps',
      body: 'See your recommended bundle opens Insurance options with plans matched to the gaps found here, which you can adjust before checkout.',
      nextLabel: 'Finish'
    }
  ];

  // A step can point at one element or at a run of them, such as the first few quotes.
  function targetRect(step) {
    const found = [].concat(step.target()).filter(Boolean);
    if (!found.length) return null;
    const rects = found.map(el => el.getBoundingClientRect());
    const top = Math.min(...rects.map(r => r.top));
    const left = Math.min(...rects.map(r => r.left));
    const right = Math.max(...rects.map(r => r.right));
    const bottom = Math.max(...rects.map(r => r.bottom));
    return { top, left, right, bottom, width: right - left, height: bottom - top };
  }

  let index = -1;
  let layer, spotlight, card, live;
  let busy = false;
  let returnFocus = null;

  function build() {
    layer = document.createElement('div');
    layer.className = 'xray-tour';
    layer.innerHTML = `
      <div class="xray-tour-spotlight" aria-hidden="true"></div>
      <div class="xray-tour-card" role="dialog" aria-modal="false" aria-labelledby="xray-tour-title" aria-describedby="xray-tour-body" tabindex="-1">
        <div class="xray-tour-top">
          <span class="xray-tour-count"></span>
          <button type="button" class="xray-tour-close" aria-label="Close the tour">&times;</button>
        </div>
        <h3 id="xray-tour-title"></h3>
        <p id="xray-tour-body"></p>
        <div class="xray-tour-actions">
          <div class="xray-tour-dots" aria-hidden="true">${steps.map(() => '<span></span>').join('')}</div>
          <button type="button" class="secondary xray-tour-back">Back</button>
          <button type="button" class="xray-tour-next">Next</button>
        </div>
      </div>
      <p class="xray-tour-live" role="status"></p>`;
    document.body.appendChild(layer);
    spotlight = layer.querySelector('.xray-tour-spotlight');
    card = layer.querySelector('.xray-tour-card');
    live = layer.querySelector('.xray-tour-live');
    layer.querySelector('.xray-tour-close').addEventListener('click', close);
    layer.querySelector('.xray-tour-back').addEventListener('click', () => go(index - 1));
    layer.querySelector('.xray-tour-next').addEventListener('click', () => go(index + 1));
  }

  // Keep the spotlight and card on the current target as the page scrolls or resizes.
  function place() {
    if (!layer || index < 0) return;
    const rect = targetRect(steps[index]);
    if (!rect) return;
    const pad = 8;
    Object.assign(spotlight.style, {
      top: `${rect.top - pad}px`,
      left: `${rect.left - pad}px`,
      width: `${rect.width + pad * 2}px`,
      height: `${rect.height + pad * 2}px`
    });

    // Phones get a sheet docked to the bottom of the screen. Wider screens get a card next to
    // the target: below it, above it, then to either side, whichever fits first.
    if (window.innerWidth < 640) {
      card.classList.add('is-docked');
      card.style.top = card.style.left = '';
      return;
    }
    card.classList.remove('is-docked');
    const gap = 14;
    const cardBox = card.getBoundingClientRect();
    const below = rect.bottom + pad + gap;
    const above = rect.top - pad - gap - cardBox.height;
    const right = rect.right + pad + gap;
    const leftSide = rect.left - pad - gap - cardBox.width;
    const fitTop = Math.min(Math.max(12, rect.top), window.innerHeight - cardBox.height - 12);
    const alignedLeft = Math.min(Math.max(12, rect.left), window.innerWidth - cardBox.width - 12);
    let top;
    let left = alignedLeft;
    if (below + cardBox.height <= window.innerHeight - 12) top = below;
    else if (above >= 12) top = above;
    else if (right + cardBox.width <= window.innerWidth - 12) { top = fitTop; left = right; }
    else if (leftSide >= 12) { top = fitTop; left = leftSide; }
    else { top = window.innerHeight - cardBox.height - 12; left = window.innerWidth - cardBox.width - 12; }
    card.style.top = `${top}px`;
    card.style.left = `${left}px`;
  }

  async function go(next) {
    if (busy) return;
    if (next >= steps.length) return close();
    if (next < 0) return;
    busy = true;
    layer.classList.add('is-moving');
    const step = steps[next];
    const nextButton = layer.querySelector('.xray-tour-next');
    const leavingForReport = index >= 0 && steps[index].view === 'input' && step.view === 'report';
    if (leavingForReport) {
      nextButton.textContent = 'Reading…';
      nextButton.disabled = true;
    }

    if (step.view === 'input') await showInput();
    else await showReport();
    if (step.prepare) await step.prepare();
    nextButton.disabled = false;

    const first = [].concat(step.target()).filter(Boolean)[0];
    if (!first) {
      // A step only appears when the page has something to show for it.
      busy = false;
      layer.classList.remove('is-moving');
      return go(next > index ? next + 1 : next - 1);
    }
    index = next;
    // On phones the card is a sheet along the bottom, so the page gets extra room at the end
    // and each target is centred in the space above the sheet. Targets taller than that space
    // line up with the top of the screen instead.
    const docked = window.innerWidth < 640;
    const sheet = docked ? (card.offsetHeight || 240) + 24 : 0;
    document.body.style.paddingBottom = docked ? `${sheet}px` : '';
    const box = targetRect(step);
    const room = window.innerHeight - sheet;
    const shift = box.height > room - 24 ? box.top - 16 : box.top + box.height / 2 - room / 2;
    window.scrollBy({ top: shift, behavior: reduceMotion() ? 'auto' : 'smooth' });
    await wait(reduceMotion() ? 0 : 380);

    layer.querySelector('.xray-tour-count').textContent = `${index + 1} of ${steps.length}`;
    layer.querySelector('#xray-tour-title').textContent = step.title;
    layer.querySelector('#xray-tour-body').textContent = step.body;
    layer.querySelectorAll('.xray-tour-dots span').forEach((dot, i) => dot.classList.toggle('is-on', i === index));
    layer.querySelector('.xray-tour-back').hidden = index === 0;
    nextButton.textContent = step.nextLabel ?? 'Next';
    live.textContent = `Step ${index + 1} of ${steps.length}: ${step.title}`;

    place();
    layer.classList.remove('is-moving');
    card.focus({ preventScroll: true });
    busy = false;
  }

  function onKey(event) {
    if (!layer) return;
    if (event.key === 'Escape') close();
    else if (event.key === 'ArrowRight' && !event.target.closest('input, select, textarea')) go(index + 1);
    else if (event.key === 'ArrowLeft' && !event.target.closest('input, select, textarea')) go(index - 1);
  }

  function open() {
    if (layer) return;
    returnFocus = document.activeElement;
    build();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, { passive: true });
    document.addEventListener('keydown', onKey);
    index = -1;
    go(0);
  }

  function close() {
    if (!layer) return;
    window.removeEventListener('resize', place);
    window.removeEventListener('scroll', place);
    document.removeEventListener('keydown', onKey);
    layer.remove();
    layer = null;
    document.body.style.paddingBottom = '';
    index = -1;
    busy = false;
    // Hand focus back to where it was, or to the heading of the view now showing.
    const visible = el => el && document.contains(el) && el !== document.body && el.getClientRects().length;
    const heading = document.getElementById(inReport() ? 'xray-report-title' : 'xray-input-title');
    (visible(returnFocus) ? returnFocus : heading)?.focus?.({ preventScroll: true });
  }

  startButton?.addEventListener('click', open);
  if (new URLSearchParams(window.location.search).has('tour')) {
    window.addEventListener('load', () => setTimeout(open, 150), { once: true });
  }
})();
