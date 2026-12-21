// Headless regression for OFX / QFX import + statement reconciliation.
//
//   node scripts/verify-ofx.mjs [baseUrl]
//
// Drives the exported web build end to end with synthetic OFX 1.x SGML files:
//   • structured OFX goes straight to statement details (no column mapping)
//   • account number is masked; institution/period/closing are shown
//   • preview shows the canonicalised row (Swiggy) before anything is saved
//   • review shows a Matched reconciliation card counting the staged row
//   • confirming writes one row and the committed batch still reconciles
//   • a statement with a wrong closing balance shows a Difference card
//   • /review lists staged statements with their status and links back
//   • abandoning the staged batch removes it everywhere
// Screenshots land in screenshots/phase9-ofx-*.png.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const base = (process.argv[2] ?? 'http://localhost:8081').replace(/\/$/, '');
const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];
const executablePath = CHROME_CANDIDATES.find((candidate) => existsSync(candidate));
if (!executablePath) {
  console.error('No Chrome/Edge found.');
  process.exit(1);
}
mkdirSync(join(root, 'screenshots'), { recursive: true });
mkdirSync(join(root, '.expo'), { recursive: true });

const pad = (value) => String(value).padStart(2, '0');
const isoDay = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const compactDay = (iso) => iso.replace(/-/g, '');
const addDays = (baseDate, days) => new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + days);
const formatIndian = (minor) => new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(minor / 100);
const decimal = (minor) => (minor / 100).toFixed(2);

const today = new Date();
const firstPeriodStart = addDays(today, 1);
const firstTxn = addDays(today, 2);
const firstPeriodEnd = addDays(today, 10);
const secondPeriodStart = addDays(today, 11);
const secondTxn = addDays(today, 12);
const secondPeriodEnd = addDays(today, 20);

function buildOfx({ periodStart, periodEnd, txDate, amountMinor, name, memo, fitId, closingMinor, accountId = '1234567890' }) {
  return `OFXHEADER:100
DATA:OFXSGML
VERSION:102
SECURITY:NONE
ENCODING:USASCII
CHARSET:1252
COMPRESSION:NONE
OLDFILEUID:NONE
NEWFILEUID:NONE

<OFX>
<SIGNONMSGSRSV1>
<SONRS>
<STATUS><CODE>0<SEVERITY>INFO</STATUS>
<DTSERVER>${compactDay(isoDay(today))}120000
<LANGUAGE>ENG
<FI><ORG>HDFC Bank<FID>501</FI>
</SONRS>
</SIGNONMSGSRSV1>
<BANKMSGSRSV1>
<STMTTRNRS>
<TRNUID>1001
<STATUS><CODE>0<SEVERITY>INFO</STATUS>
<STMTRS>
<CURDEF>INR
<BANKACCTFROM>
<BANKID>HDFC0001234
<ACCTID>${accountId}
<ACCTTYPE>SAVINGS
</BANKACCTFROM>
<BANKTRANLIST>
<DTSTART>${compactDay(isoDay(periodStart))}000000
<DTEND>${compactDay(isoDay(periodEnd))}235959
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>${compactDay(isoDay(txDate))}120000
<TRNAMT>${decimal(amountMinor)}
<FITID>${fitId}
<NAME>${name}
<MEMO>${memo}
</STMTTRN>
</BANKTRANLIST>
<LEDGERBAL>
<BALAMT>${decimal(closingMinor)}
<DTASOF>${compactDay(isoDay(periodEnd))}235959
</LEDGERBAL>
</STMTRS>
</STMTTRNRS>
</BANKMSGSRSV1>
</OFX>`;
}

const browser = await puppeteer.launch({
  executablePath,
  headless: true,
  args: ['--window-size=900,1000', '--disable-gpu', '--no-first-run', '--disable-extensions'],
  defaultViewport: null,
});
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text());
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const body = () => page.evaluate(() => document.body.innerText || '');
const results = [];
const check = (label, pass, detail = '') => {
  results.push({ label, pass });
  console.log(`${pass ? '✓' : '✗'} ${label}${detail ? ` — ${detail}` : ''}`);
};
async function waitText(text, timeout = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if ((await body()).includes(text)) return true;
    await sleep(250);
  }
  return false;
}
async function waitGone(text, timeout = 12000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (!(await body()).includes(text)) return true;
    await sleep(250);
  }
  return false;
}
async function go(path, marker) {
  await page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  const ok = marker ? await waitText(marker, 30000) : true;
  await sleep(1500);
  return ok;
}
async function shot(name) {
  await page.screenshot({ path: join(root, 'screenshots', name) });
}
async function clickText(text, { last = true } = {}) {
  const ok = await page.evaluate(
    (needle, preferLast) => {
      const matches = Array.from(document.querySelectorAll('div, span, p')).filter((node) => {
        if ((node.textContent || '').trim() !== needle) return false;
        const rect = node.getBoundingClientRect();
        const style = getComputedStyle(node);
        return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
      });
      const target = preferLast ? matches[matches.length - 1] : matches[0];
      if (!target) return false;
      target.scrollIntoView({ block: 'center' });
      target.click();
      return true;
    },
    text,
    last,
  );
  await sleep(500);
  return ok;
}
async function clickTextPrefix(prefix) {
  const ok = await page.evaluate((needle) => {
    const matches = Array.from(document.querySelectorAll('div, span, p')).filter((node) => {
      if (!(node.textContent || '').trim().startsWith(needle)) return false;
      const rect = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
    });
    const target = matches[matches.length - 1];
    if (!target) return false;
    target.scrollIntoView({ block: 'center' });
    target.click();
    return true;
  }, prefix);
  await sleep(600);
  return ok;
}
/** Real mouse click so the DocumentPicker file input opens with user activation. */
async function clickReal(text) {
  const point = await page.evaluate((needle) => {
    const nodes = Array.from(document.querySelectorAll('div, span, p')).filter((node) => {
      if ((node.textContent || '').trim() !== needle) return false;
      const rect = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
    });
    const node = nodes[nodes.length - 1];
    if (!node) return null;
    node.scrollIntoView({ block: 'center' });
    const rect = node.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }, text);
  if (!point) return false;
  await page.mouse.click(point.x, point.y);
  return true;
}

/* 1 — read the seeded Kotak Bank balance from Accounts */
check('accounts opens', await go('/accounts', 'Accounts'));
await waitText('Kotak Bank', 20000);
await sleep(1200);
const accountsText = await body();
const kotakMatch = /Kotak Bank[\s\S]{0,160}?₹([0-9][0-9,]*(?:\.[0-9]+)?)/.exec(accountsText);
const kotakMinor = kotakMatch ? Math.round(Number(kotakMatch[1].replace(/,/g, '')) * 100) : null;
check('reads seeded Kotak Bank balance', kotakMinor !== null && kotakMinor > 0, kotakMatch?.[1] ?? 'not found');
if (kotakMinor === null) {
  await browser.close();
  process.exit(1);
}

/* 2 — first OFX closes exactly where the ledger will after confirming the staged row */
const firstMinor = -124900;
const firstClosing = kotakMinor + firstMinor;
const firstPath = join(root, '.expo', 'ofx-first.ofx');
writeFileSync(
  firstPath,
  buildOfx({
    periodStart: firstPeriodStart,
    periodEnd: firstPeriodEnd,
    txDate: firstTxn,
    amountMinor: firstMinor,
    name: 'SWIGGY',
    memo: 'SWIGGY BANDRA',
    fitId: 'OFX-1001',
    closingMinor: firstClosing,
  }),
  'utf8',
);

check('data screen opens', await go('/data', 'Import & export'));
const chooserPromise = page.waitForFileChooser({ timeout: 15000 });
const clickedImport = await clickReal('Import OFX / QFX statement');
check('OFX import row is clickable', clickedImport);
try {
  const firstChooser = await chooserPromise;
  await firstChooser.accept([firstPath]);
} catch (error) {
  check('file chooser opens', false, String(error).slice(0, 80));
}
const detailsOpen = await waitText('Statement details', 15000);
check('OFX goes straight to statement details (no column map)', detailsOpen && (await body()).includes('OFX statement'));
const detailsText = await body();
check('statement summary masks the account number', detailsText.includes('••••7890') && !detailsText.includes('1234567890'));
check(
  'statement summary shows institution, period and closing',
  detailsText.includes('HDFC Bank') && detailsText.includes(`₹${formatIndian(firstClosing)}`),
);
check('no column mapping UI for OFX', !detailsText.includes('Column mapping') && !detailsText.includes('Column:'));
await shot('phase9-ofx-details.png');

check('preview import button works', await clickText('Preview import'));
const previewReady = (await waitText('Swiggy')) && (await body()).includes('No records saved yet');
check('OFX rows render in the shared preview', previewReady);
await shot('phase9-ofx-preview.png');

check('stage for review works', await clickTextPrefix('Review '));
const reviewReady = await waitText('Statement reconciliation');
check('review screen opens for the staged OFX batch', reviewReady && (await body()).includes('Review transactions'));
const reviewText = await body();
check('reconciliation card is present', reviewText.includes('Statement reconciliation'));
check('reconciliation reports matched with staged row counted', reviewText.includes('Matches your ledger') && reviewText.includes('Includes 1 staged row'));
check(
  'reconciliation shows statement closing and expected ledger closing',
  reviewText.includes(`₹${formatIndian(firstClosing)}`) && reviewText.includes('Exact match'),
  `₹${formatIndian(firstClosing)}`,
);
await shot('phase9-ofx-review-matched.png');
const batchOneId = page.url().split('/import/')[1]?.split(/[?#]/)[0] ?? '';

/* 3 — confirm the batch, then re-open it to see the committed reconciliation card */
check('confirm adds the staged row', await clickTextPrefix('Add 1 transaction'));
check('confirm leaves the review screen', await waitGone('Statement reconciliation', 15000));
check('committed batch opens with reconciliation still matched', await go(`/import/${batchOneId}`, 'Import complete'));
await sleep(1200);
const committedText = await body();
check('committed reconciliation card is matched', committedText.includes('Statement reconciliation') && committedText.includes('Matched'));
await shot('phase9-ofx-committed.png');

/* 4 — second OFX with a deliberately wrong closing balance shows a difference */
const secondMinor = -50000;
const secondClosingWrong = firstClosing + 50000;
const secondPath = join(root, '.expo', 'ofx-second.ofx');
writeFileSync(
  secondPath,
  buildOfx({
    periodStart: secondPeriodStart,
    periodEnd: secondPeriodEnd,
    txDate: secondTxn,
    amountMinor: secondMinor,
    name: 'STARBUCKS',
    memo: 'STARBUCKS INDIRANAGAR',
    fitId: 'OFX-1002',
    closingMinor: secondClosingWrong,
  }),
  'utf8',
);
check('data screen reopens', await go('/data', 'Import & export'));
const chooserTwo = page.waitForFileChooser({ timeout: 15000 });
const clickedTwo = await clickReal('Import OFX / QFX statement');
check('second OFX row is clickable', clickedTwo);
try {
  const chooser = await chooserTwo;
  await chooser.accept([secondPath]);
} catch (error) {
  check('second file chooser opens', false, String(error).slice(0, 80));
}
await waitText('Statement details', 15000);
await clickText('Preview import');
await waitText('Starbucks', 15000);
await clickTextPrefix('Review ');
await waitText('Statement reconciliation', 15000);
const diffText = await body();
check(
  'reconciliation reports a difference when the closing does not match',
  diffText.includes('Difference') && diffText.includes('Statement closing is above your ledger'),
);
check('difference card names the direction', diffText.includes('Statement is above the ledger'));
await shot('phase9-ofx-review-difference.png');

/* 5 — Review screen lists staged statements to reconcile and links back */
check('review screen opens', await go('/review', 'Review'));
const reviewListText = await body();
check('review lists staged statement reconciliation', reviewListText.includes('Staged statements to reconcile') && reviewListText.includes('ofx-second.ofx'));
check('review shows the difference status in plain words', reviewListText.includes('Difference'));
await shot('phase9-ofx-review-list.png');

check('statement row links to the staged review', await clickText('ofx-second.ofx'));
check('opens the staged batch', await waitText('Statement reconciliation', 12000));
check('abandon import opens confirmation', await clickText('Abandon import'));
check('confirm abandon button appears', await waitText('Delete & abandon', 8000));
check('abandon confirms and deletes the batch', await clickText('Delete & abandon'));
await sleep(1500);
check('staged statement is gone from review', (await go('/review', 'Review')) && !(await body()).includes('ofx-second.ofx'));

console.log('\nconsole errors:', errors.length ? Array.from(new Set(errors)).slice(0, 8) : 'none');
const failed = results.filter((entry) => !entry.pass).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
await browser.close();
process.exit(failed > 0 || errors.length > 0 ? 1 : 0);
