// Renders the fictional sample business-and-insurance summaries to real PDFs (with a text
// layer the on-device reader can parse) using headless Chrome, and bundles their bytes as a
// data module so the sample buttons work with no server change.
//   node frontend/features/risk-xray/make-sample.mjs
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { mkdirSync, writeFileSync, statSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, 'assets');
mkdirSync(out, { recursive: true });
const work = mkdtempSync(join(tmpdir(), 'shield-sample-'));
const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');

const style = `<meta charset="utf-8"><style>
  @page { size: A4; margin: 18mm; }
  body { font-family: 'Segoe UI', Arial, sans-serif; color: #1f2a28; font-size: 11pt; line-height: 1.5; }
  .wm { position: fixed; top: 42%; left: 0; right: 0; text-align: center; font-size: 86pt; font-weight: 800; color: rgba(12,98,87,.06); transform: rotate(-20deg); }
  h1 { font-size: 20pt; margin: 0; }
  .sub { color: #5a6966; margin: 2px 0 18px; }
  h2 { font-size: 12pt; color: #0c6257; border-bottom: 1px solid #ccd8d4; padding-bottom: 3px; margin: 20px 0 8px; }
  table { width: 100%; border-collapse: collapse; }
  td, th { text-align: left; padding: 5px 6px; font-size: 10.5pt; }
  th { border-bottom: 1px solid #ccd8d4; color: #5a6966; }
  tr + tr td { border-top: 1px solid #eef2f1; }
  .note { color: #5a6966; font-size: 9.5pt; margin-top: 18px; }
</style>`;

function docHtml({ name, sub, profile, operations, insurance, note }) {
  const profileRows = profile.map(([k, v]) => `<tr><td><b>${esc(k)}</b></td><td>${esc(v)}</td></tr>`).join('');
  const ops = operations.map(p => `<p>${esc(p)}</p>`).join('');
  const insuranceBlock = insurance.length
    ? `<table><tr><th>Policy</th><th>Insurer</th><th>Sum insured</th></tr>${insurance.map(r => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td><td>${esc(r[2])}</td></tr>`).join('')}</table>`
    : `<p>No insurance is currently recorded for this business.</p>`;
  return `<!doctype html>${style}<div class="wm">SAMPLE</div>
    <h1>${esc(name)}</h1>
    <p class="sub">${esc(sub)}</p>
    <h2>Business profile</h2>
    <table>${profileRows}</table>
    <h2>How the business operates</h2>
    ${ops}
    <h2>Insurance currently on record</h2>
    ${insuranceBlock}
    <p class="note">${esc(note)}</p>`;
}

// A financial statement is mostly tables, not prose. This one lets the reader prove it can
// pull revenue, assets, inventory and staff costs straight off a balance sheet and P&L.
function statementHtml() {
  const row = (label, a, b) => `<tr><td>${esc(label)}</td><td style="text-align:right">${a}</td><td style="text-align:right">${b}</td></tr>`;
  return `<!doctype html>${style}<div class="wm">SAMPLE</div>
    <h1>Harbourfront Trading Pte Ltd</h1>
    <p class="sub">Financial Statements for the year ended 31 December 2025 · Fictional record for the SME Shield AI demo</p>
    <h2>Statement of comprehensive income</h2>
    <table>
      <tr><th>&nbsp;</th><th style="text-align:right">FY2025 (S$)</th><th style="text-align:right">FY2024 (S$)</th></tr>
      ${row('Revenue', '4,100,000', '3,650,000')}
      ${row('Cost of sales', '(2,480,000)', '(2,210,000)')}
      ${row('Gross profit', '1,620,000', '1,440,000')}
      ${row('Staff costs', '(912,000)', '(848,000)')}
      ${row('Depreciation of property, plant and equipment', '(184,000)', '(176,000)')}
      ${row('Other operating expenses', '(240,000)', '(226,000)')}
      ${row('Profit before tax', '284,000', '190,000')}
    </table>
    <h2>Statement of financial position</h2>
    <table>
      <tr><th>&nbsp;</th><th style="text-align:right">FY2025 (S$)</th><th style="text-align:right">FY2024 (S$)</th></tr>
      ${row('Property, plant and equipment', '1,260,000', '1,180,000')}
      ${row('Inventories', '548,000', '512,000')}
      ${row('Trade receivables', '395,000', '362,000')}
      ${row('Cash and cash equivalents', '210,000', '188,000')}
      ${row('Total assets', '2,413,000', '2,242,000')}
      ${row('Trade and other payables', '(430,000)', '(401,000)')}
      ${row('Total equity', '1,983,000', '1,841,000')}
    </table>
    <p class="note">This is a fictional financial statement created for demonstration. Figures are illustrative. No insurance information is included in this document.</p>`;
}

const docs = [
  {
    key: 'retailer', label: 'Retailer', file: 'meridian-goods-summary.pdf',
    html: docHtml({
      name: 'Meridian Goods Pte Ltd',
      sub: 'Business and Insurance Summary · Fictional record for the SME Shield AI demo',
      profile: [['Registered name', 'Meridian Goods Pte Ltd'], ['UEN', 'SAMPLE-001'], ['Industry', 'Retail and wholesale trade'], ['Annual revenue', 'Approximately S$3.2 million']],
      operations: [
        'We sell online and in store, and we accept credit card and digital wallet payments through our website and point-of-sale system. Customer accounts and order records are held in our online platform.',
        'We hold inventory and move goods through third-party suppliers and shipping partners across Southeast Asia. Stock levels are managed against incoming shipments.',
        'We rely on one main supplier for our flagship product line, with limited alternatives at short notice.',
        'We employ 18 staff across our store and warehouse.'
      ],
      insurance: [['Commercial property', 'Harbour Assurance', 'S$150,000'], ['Marine cargo', 'Strait Mutual', 'S$75,000']],
      note: 'No standalone cyber or data recovery cover is currently in place. This is a fictional document created for demonstration. Figures are illustrative.'
    })
  },
  {
    key: 'manufacturer', label: 'Manufacturer', file: 'castleforge-engineering-summary.pdf',
    html: docHtml({
      name: 'Castleforge Precision Engineering Pte Ltd',
      sub: 'Business and Insurance Summary · Fictional record for the SME Shield AI demo',
      profile: [['Registered name', 'Castleforge Precision Engineering Pte Ltd'], ['UEN', 'SAMPLE-204'], ['Industry', 'Precision engineering and metalwork'], ['Annual revenue', 'Approximately S$6.5 million']],
      operations: [
        'Our work depends on specialised CNC machining equipment and calibrated tooling. If a critical machine is down, production stops until it is repaired.',
        'We rely on one main supplier for aerospace-grade steel, with few qualified alternatives at short notice.',
        'We employ 24 staff, including machine operators and shop-floor technicians.'
      ],
      insurance: [['Commercial property', 'Harbour Assurance', 'S$200,000']],
      note: 'No standalone machinery breakdown or work injury cover is listed. This is a fictional document created for demonstration. Figures are illustrative.'
    })
  },
  {
    key: 'services', label: 'Services', file: 'lumen-studio-summary.pdf',
    html: docHtml({
      name: 'Lumen Studio Pte Ltd',
      sub: 'Business and Insurance Summary · Fictional record for the SME Shield AI demo',
      profile: [['Registered name', 'Lumen Studio Pte Ltd'], ['UEN', 'SAMPLE-318'], ['Industry', 'Digital design and software services'], ['Annual revenue', 'Approximately S$850,000']],
      operations: [
        'We sell our services online and take card payments through our website for client retainers.',
        'We rely on an external IT and cloud provider to host client projects and our own systems. An outage at that provider takes us offline.',
        'We employ 12 staff across design and engineering.'
      ],
      insurance: [],
      note: 'No cyber, downtime or work injury cover is currently recorded. This is a fictional document created for demonstration. Figures are illustrative.'
    })
  },
  {
    key: 'micro', label: 'Micro shop', file: 'petal-thread-summary.pdf',
    html: docHtml({
      name: 'Petal & Thread',
      sub: 'Business and Insurance Summary · Fictional record for the SME Shield AI demo',
      profile: [['Registered name', 'Petal & Thread'], ['UEN', 'SAMPLE-477'], ['Industry', 'Home-based florist and gifts'], ['Annual revenue', 'Approximately S$180,000']],
      operations: [
        'I sell online and accept card and digital wallet payments through my web store.',
        'I run the business on my own with no employees, and buy flowers from several local wholesalers.'
      ],
      insurance: [],
      note: 'No business insurance is currently recorded. This is a fictional document created for demonstration. Figures are illustrative.'
    })
  },
  {
    key: 'financials', label: 'Financial statement', file: 'harbourfront-financials.pdf',
    html: statementHtml()
  }
];

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const port = 9352;
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'shield-pdf-'))}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));

let url;
for (let i = 0; i < 60 && !url; i++) {
  try { url = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {}
  await sleep(200);
}
const ws = new WebSocket(url);
await new Promise(r => ws.addEventListener('open', r, { once: true }));
let id = 0; const pend = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m.result); pend.delete(m.id); } });
const send = (method, params = {}) => new Promise(r => { const n = ++id; pend.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
await send('Page.enable');

const bundle = [];
for (const doc of docs) {
  const src = join(work, doc.key + '.html');
  writeFileSync(src, doc.html);
  await send('Page.navigate', { url: pathToFileURL(src).href });
  await sleep(700);
  const pdf = await send('Page.printToPDF', { printBackground: true, preferCSSPageSize: true });
  const dest = join(out, doc.file);
  writeFileSync(dest, Buffer.from(pdf.data, 'base64'));
  console.log('wrote', doc.file, statSync(dest).size, 'bytes');
  bundle.push({ key: doc.key, label: doc.label, file: doc.file, data: 'data:application/pdf;base64,' + pdf.data });
}

writeFileSync(
  join(out, 'samples.js'),
  '// Written by make-sample.mjs. Fictional sample documents bundled so the sample buttons work\n'
  + '// with no server change and even when the page is opened straight from disk.\n'
  + 'window.SHIELD_SAMPLES = ' + JSON.stringify(bundle, null, 2) + ';\n'
);
console.log('wrote samples.js with', bundle.length, 'documents');
ws.close();
chrome.kill();
