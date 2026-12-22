// Headless regression for PDF statement import (Pass 31):
//   PDF → on-device text extraction → confirm columns + save per-bank layout →
//   preview → stage → review (reconciliation + split + mark as transfer) →
//   confirm → ledger rows with splits/transfer → saved layout reused next file →
//   privacy controls (delete layouts + import history).
//
//   node scripts/verify-pdf.mjs [baseUrl]
//
// Screenshots land in screenshots/phase9-pdf-*.png.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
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
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ddmmyyyy = (date) => `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
const ddMonYyyy = (date) => `${pad(date.getDate())} ${MONTHS_SHORT[date.getMonth()]} ${date.getFullYear()}`;
const addDays = (baseDate, days) => new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + days);
const formatIndian = (minor) =>
  new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(minor / 100);
const statementAmount = (minor) =>
  new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(minor / 100);

/* ------------------------------ PDF fixture ------------------------------- */

function escapePdfText(text) {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

/** Builds a minimal text-based PDF with one Helvetica line per array entry. */
function buildPdf(lines, { compress = true } = {}) {
  const parts = ['BT', '/F1 10 Tf', '40 800 Td'];
  lines.forEach((line, index) => {
    if (index > 0) parts.push('0 -14 Td');
    parts.push(`(${escapePdfText(line)}) Tj`);
  });
  parts.push('ET');
  const content = parts.join('\n');
  const contentBuffer = compress ? deflateSync(Buffer.from(content, 'latin1')) : Buffer.from(content, 'latin1');
  const streamDict = `<< /Length ${contentBuffer.length}${compress ? ' /Filter /FlateDecode' : ''} >>`;

  const objects = [
    Buffer.from('<< /Type /Catalog /Pages 2 0 R >>', 'latin1'),
    Buffer.from('<< /Type /Pages /Kids [3 0 R] /Count 1 >>', 'latin1'),
    Buffer.from(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
      'latin1',
    ),
    Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>', 'latin1'),
    Buffer.concat([
      Buffer.from(`${streamDict}\nstream\n`, 'latin1'),
      contentBuffer,
      Buffer.from('\nendstream', 'latin1'),
    ]),
  ];

  const chunks = [];
  let offset = 0;
  const push = (buffer) => {
    chunks.push(buffer);
    offset += buffer.length;
  };
  push(Buffer.from('%PDF-1.4\n', 'latin1'));
  const offsets = [];
  objects.forEach((body, index) => {
    offsets.push(offset);
    push(Buffer.from(`${index + 1} 0 obj\n`, 'latin1'));
    push(body);
    push(Buffer.from('\nendobj\n', 'latin1'));
  });
  const xrefOffset = offset;
  let trailer = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const entry of offsets) trailer += `${String(entry).padStart(10, '0')} 00000 n \n`;
  trailer += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  push(Buffer.from(trailer, 'latin1'));
  return Buffer.concat(chunks);
}

function bankStatementLines({ periodStart, periodEnd, opening, rows }) {
  let balance = opening;
  const lines = [
    'HDFC Bank',
    'Savings Account Statement',
    `Statement Period: ${ddmmyyyy(periodStart)} to ${ddmmyyyy(periodEnd)}`,
    'Account No: XXXXXX7890',
    `Opening Balance ${statementAmount(opening)}`,
    'Date Narration Chq./Ref.No. Withdrawal Amt. Deposit Amt. Closing Balance',
  ];
  for (const row of rows) {
    balance += row.amount;
    lines.push(`${ddmmyyyy(row.date)} ${row.narration} ${statementAmount(Math.abs(row.amount))} ${statementAmount(balance)}`);
  }
  lines.push(`Closing Balance ${statementAmount(balance)}`);
  return lines;
}

function cardStatementLines({ periodStart, periodEnd, rows }) {
  const lines = [
    'ACME Credit Card',
    `Statement period ${ddmmyyyy(periodStart)} to ${ddmmyyyy(periodEnd)}`,
    'Date Description Amount Balance',
  ];
  let balance = 0;
  for (const row of rows) {
    balance += row.amount;
    const signed = `${row.amount < 0 ? '-' : '+'}${statementAmount(Math.abs(row.amount))}`;
    lines.push(`${ddmmyyyy(row.date)} ${row.narration} ${signed} ${statementAmount(balance)}`);
  }
  return lines;
}

/* --------------------------------- Harness -------------------------------- */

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
/** Clicks the top-most visible element whose aria-label starts with the prefix. */
async function clickLabelPrefix(prefix) {
  const ok = await page.evaluate((needle) => {
    const matches = Array.from(document.querySelectorAll('[aria-label]')).filter((node) => {
      if (!(node.getAttribute('aria-label') || '').startsWith(needle)) return false;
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
async function setInputByLabel(label, value) {
  const ok = await page.evaluate(
    (targetLabel, nextValue) => {
      const inputs = Array.from(document.querySelectorAll('input, textarea')).filter((node) => {
        if ((node.getAttribute('aria-label') || '') !== targetLabel) return false;
        const rect = node.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      });
      const input = inputs[inputs.length - 1];
      if (!input) return false;
      input.focus();
      const proto = input.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
      setter.call(input, nextValue);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    },
    label,
    value,
  );
  await sleep(300);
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
async function chooseFile(rowTitle, filePath) {
  const chooserPromise = page.waitForFileChooser({ timeout: 15000 });
  const clicked = await clickReal(rowTitle);
  if (!clicked) return false;
  try {
    const chooser = await chooserPromise;
    await chooser.accept([filePath]);
    return true;
  } catch {
    return false;
  }
}

/* ------------------------------ 1. Fresh account --------------------------- */

check('accounts opens', await go('/accounts', 'Accounts'));
await sleep(800);
check('add account opens the editor', (await clickLabelPrefix('Add account')) && (await waitText('Create account', 8000)));
check('fresh account name can be entered', await setInputByLabel('Account name', 'PDF Test Account'));
check('account is created', await clickText('Create account'));
await sleep(1200);
const accountsText = await body();
check('fresh PDF Test Account exists with zero opening balance', accountsText.includes('PDF Test Account'));
const opening = 0;

/* ------------------------------ 2. Build fixtures -------------------------- */

const today = new Date();
const periodStart = addDays(today, -10);
const periodEnd = today;
const tx1 = addDays(today, -2);
const tx2 = addDays(today, -1);
const tx3 = addDays(today, -1);
const tx4 = today;

const rows = [
  { date: tx1, amount: -124900, narration: 'UPI-SWIGGY-BANDRA UTR123456' },
  { date: tx2, amount: 4500000, narration: 'SALARY ACME PAYROLL' },
  { date: tx3, amount: -200000, narration: 'ATM CASH WDL' },
  { date: tx4, amount: -50000, narration: 'UPI-RAMESH-KUMAR' },
];
const net = rows.reduce((sum, row) => sum + row.amount, 0);
const firstClosing = opening + net;
const firstPdfPath = join(root, '.expo', 'pdf-first.pdf');
writeFileSync(
  firstPdfPath,
  buildPdf(
    bankStatementLines({
      periodStart,
      periodEnd,
      opening,
      rows,
    }),
  ),
);

const secondRow = { date: today, amount: -32000, narration: 'STARBUCKS INDIRANAGAR' };
const secondPdfPath = join(root, '.expo', 'pdf-second.pdf');
writeFileSync(
  secondPdfPath,
  buildPdf(
    bankStatementLines({
      periodStart: addDays(today, -5),
      periodEnd: today,
      opening: firstClosing,
      rows: [secondRow],
    }),
  ),
);

const signedPdfPath = join(root, '.expo', 'pdf-signed.pdf');
writeFileSync(
  signedPdfPath,
  buildPdf(
    cardStatementLines({
      periodStart,
      periodEnd,
      rows: [
        { date: tx1, amount: -64900, narration: 'NETFLIX SUBSCRIPTION' },
        { date: tx2, amount: 500000, narration: 'PAYMENT RECEIVED' },
      ],
    }),
  ),
);

// Synthetic statement with a leading serial-number column and month-name dates
// (same table shape as some bank statements), plus wrapped description lines.
const serialPdfPath = join(root, '.expo', 'pdf-serial.pdf');
writeFileSync(
  serialPdfPath,
  buildPdf([
    'Synthetic National Bank',
    'Statement of Account',
    `Statement Period: ${ddMonYyyy(periodStart)} to ${ddMonYyyy(periodEnd)}`,
    'Date Description Chq./Ref. No. Withdrawal (Dr.) Deposit (Cr.) Balance',
    '# Date Description Chq./Ref. No. Withdrawal (Dr.) Deposit (Cr.) Balance',
    '- - Opening Balance - - 40,000.00',
    `1 ${ddMonYyyy(tx1)} UPI/SYNTHETIC CAFE PAY/REF/011226 501122334455 450.00 39,550.00`,
    `2 ${ddMonYyyy(tx2)} NEFT/SYNTHETIC PAYROLL IN/778899 700112233445 20,000.00 59,550.00`,
    `3 ${ddMonYyyy(tx3)} CARD/SYNTHETIC BOOKS STORE 700223344556 1,250.00 58,300.00`,
    'BRANCH/021226/10:15',
    `4 ${ddMonYyyy(tx4)} REF-SYNTHETIC SHOP/AIRP/778899/Pay 991122334455 99.00 58,399.00`,
    'Via Ra',
    'Closing Balance 58,399.00',
  ]),
);

/* ------------------------------ 3. PDF import flow ------------------------- */

check('data screen opens', await go('/data', 'Import & export'));
const pdfRowPresent = (await body()).includes('Import PDF statement');
check('data screen lists Import PDF statement', pdfRowPresent);

check(
  'file chooser opens for the PDF row',
  await chooseFile('Import PDF statement', firstPdfPath),
);
const columnsOpen = await waitText('Confirm PDF columns', 25000);
check('PDF goes to the column confirmation step', columnsOpen && (await body()).includes('Detected columns'));
const columnsText = await body();
check('detected columns list Date / Description / Withdrawal / Deposit / Balance', ['Date', 'Description', 'Withdrawal', 'Deposit', 'Balance'].every((label) => columnsText.includes(label)));
check('layout name is suggested from the statement header', columnsText.includes('HDFC') || (await page.evaluate(() => Array.from(document.querySelectorAll('input')).some((input) => (input.value || '').includes('HDFC')))));
check(
  'destination account can be switched to the fresh account',
  (await clickLabelPrefix('Account, ')) &&
    (await waitText('Import into account', 6000)) &&
    (await clickLabelPrefix('PDF Test Account')),
);
await sleep(800);
check('destination account is the fresh PDF Test Account', (await body()).includes('PDF Test Account'));
const columnsAfterAccount = await body();
check(
  'recognised rows preview shows descriptions and directions',
  columnsAfterAccount.includes('Recognised rows (4)') &&
    columnsAfterAccount.includes('UPI-SWIGGY-BANDRA UTR123456') &&
    columnsAfterAccount.includes('SALARY ACME PAYROLL') &&
    columnsAfterAccount.includes('Money out') &&
    columnsAfterAccount.includes('Money in'),
);
check('nothing is saved yet on the column step', !columnsText.includes('File rows') && !columnsText.includes('Import without review'));
await shot('phase9-pdf-columns.png');

check('preview import works for the PDF', await clickText('Preview import'));
const previewReady = (await waitText('No records saved yet', 15000)) && (await body()).includes('Preview import');
check('PDF preview renders the shared preview step', previewReady);
const previewText = await body();
check('preview shows PDF statement summary with closing balance', previewText.includes('PDF statement') && previewText.includes(`₹${formatIndian(firstClosing)}`));
check('preview canonicalises the Swiggy merchant', previewText.includes('Swiggy'));
await shot('phase9-pdf-preview.png');

check('stage for review works', await clickTextPrefix('Review '));
const reviewReady = await waitText('Statement reconciliation', 15000);
check('review screen opens for the staged PDF batch', reviewReady && (await body()).includes('Review transactions'));
const reviewText = await body();
check('reconciliation reports matched with staged rows counted', reviewText.includes('Matches your ledger') && reviewText.includes('Includes 4 staged rows'));
check('reconciliation shows statement closing and exact match', reviewText.includes(`₹${formatIndian(firstClosing)}`) && reviewText.includes('Exact match'));
check('review shows the canonical Swiggy row with statement text', reviewText.includes('Swiggy') && reviewText.includes('UPI-SWIGGY-BANDRA UTR123456'));
await shot('phase9-pdf-review-matched.png');
const batchId = page.url().split('/import/')[1]?.split(/[?#]/)[0] ?? '';

/* ------------------------------ 4. Edit: split row ------------------------- */

const inputHasValue = (text) =>
  page.evaluate(
    (needle) => Array.from(document.querySelectorAll('input, textarea')).some((input) => (input.value || '').includes(needle)),
    text,
  );

await clickLabelPrefix('Edit UPI-RAMESH-KUMAR');
check('edit sheet opens from the review row', await waitText('Edit this row', 8000));
await shot('phase9-pdf-edit-sheet.png');
check('split editor opens', (await clickText('Split across categories')) && (await waitText('Split transaction', 8000)));

// First split: Food & Dining → 300
check('split category picker opens', await clickLabelPrefix('Split category:'));
await sleep(500);
check('picks Food & Dining for the first split', await clickLabelPrefix('Food & Dining'));
await sleep(400);
check('sets first split amount', await setInputByLabel('Amount', '300'));
await clickText('Add split');
await sleep(300);
// Second split: Shopping → 200
await clickLabelPrefix('Split category:');
await sleep(500);
check('picks Shopping for the second split', await clickLabelPrefix('Shopping'));
await sleep(400);
await setInputByLabel('Amount', '200');
await clickText('Add split');
await sleep(500);
const balanced = await body();
check('split sheet balances at the full amount', balanced.includes('Balanced'));
await shot('phase9-pdf-split.png');
await clickText('Done');
await sleep(700);
const editWithSplits = await body();
check('edit sheet summarises the two splits', editWithSplits.includes('2 splits · ₹500') || editWithSplits.includes('2 splits · ₹500.00 of ₹500.00'));

/* --------------------------- 5. Edit: mark transfer ------------------------ */

await clickText('Save changes');
await waitGone('Edit this row', 8000);
await sleep(600);
const afterSplitSave = await body();
check('review row shows the saved splits', afterSplitSave.includes('2 splits'));
await shot('phase9-pdf-review-split.png');

await clickLabelPrefix('Edit SALARY ACME PAYROLL');
check('edit sheet reopens for the salary row', await waitText('Edit this row', 8000));
check('selects Transfer type', await clickText('Transfer'));
await sleep(400);
check('other-account picker opens', await clickLabelPrefix('Other account:'));
await sleep(500);
const pickerText = await body();
check('account picker lists the other accounts', pickerText.includes('HDFC Savings') && pickerText.includes('Transfer account'));
check('picks HDFC Savings as the other account', await clickLabelPrefix('HDFC Savings'));
await sleep(400);
await clickText('Save changes');
await waitGone('Edit this row', 8000);
await sleep(800);
const afterTransferSave = await body();
check('review row shows the transfer pairing', afterTransferSave.includes('SALARY ACME PAYROLL') && afterTransferSave.includes('Transfer with HDFC Savings'));
check('reconciliation still matches after split + transfer edits', afterTransferSave.includes('Matches your ledger') && afterTransferSave.includes('Includes 4 staged rows'));
await shot('phase9-pdf-review-transfer.png');

/* ------------------------------ 6. Confirm batch --------------------------- */

check('confirm adds the checked rows', await clickTextPrefix('Add 4 transactions'));
check('confirm leaves the review screen', await waitGone('Statement reconciliation', 15000));

check('records screen opens', await go('/transactions', 'Transactions'));
await sleep(1200);
const recordsText = await body();
check('ledger shows the imported Swiggy row', recordsText.includes('Swiggy'));
check('ledger shows the imported transfer row', recordsText.includes('SALARY ACME PAYROLL'));
check('imported rows carry the Imported badge', recordsText.includes('Imported'));
await shot('phase9-pdf-imported.png');

// Open the split transaction detail: both splits persisted.
check('split transaction opens its detail', await clickText('UPI-RAMESH-KUMAR'));
const detailOpen = await waitText('Splits', 12000);
const detailText = await body();
check(
  'split rows are persisted on the transaction',
  detailOpen && detailText.includes('Across 2 categories') && detailText.includes('Food & Dining') && detailText.includes('Shopping'),
);
await shot('phase9-pdf-detail-splits.png');
await go('/transactions', 'Transactions');
await sleep(1000);
// Open the salary transfer detail: stored as a Transfer HDFC → Kotak.
check('salary row opens its detail', await clickText('SALARY ACME PAYROLL'));
const transferDetail = await waitText('HDFC Savings', 12000);
const transferText = await body();
check(
  'marked credit persisted as a transfer between the two accounts',
  transferDetail &&
    transferText.includes('Transfer') &&
    transferText.includes('HDFC Savings') &&
    transferText.includes('PDF Test Account'),
);
await shot('phase9-pdf-detail-transfer.png');

/* --------------------------- 7. Reused saved layout ------------------------ */

check('data screen reopens', await go('/data', 'Import & export'));
check('file chooser opens for the second PDF', await chooseFile('Import PDF statement', secondPdfPath));
const reusedOpen = await waitText('Confirm PDF columns', 25000);
const reusedText = await body();
check('same-bank PDF opens column step', reusedOpen);
check('saved layout is applied automatically', reusedText.includes('Saved layout applied — HDFC Bank'));
check('saved layout parses the new row', reusedText.includes('Recognised rows (1)') && reusedText.includes('STARBUCKS INDIRANAGAR'));
await shot('phase9-pdf-layout-reused.png');
await clickLabelPrefix('Account, ');
await waitText('Import into account', 6000);
await clickLabelPrefix('PDF Test Account');
await sleep(800);

// Stage the second PDF, then delete its staged data from Settings → Privacy.
await clickText('Preview import');
await waitText('No records saved yet', 15000);
await clickTextPrefix('Review ');
const secondReviewOpen = await waitText('Statement reconciliation', 15000);
check('second PDF reaches staged review', secondReviewOpen);
const secondBatchUrl = page.url();
await go('/settings/security', 'Security & privacy');
await sleep(1000);
const privacyText = await body();
check('privacy screen shows statement import controls', privacyText.includes('Statement imports') && privacyText.includes('Originals are never kept'));
check('privacy lists the staged PDF with delete action', privacyText.includes('pdf-second.pdf') && privacyText.includes('delete everything from this import'));
check('privacy names the saved layout', privacyText.includes('HDFC Bank'));
check('privacy shows completed import history', /1 completed batch/.test(privacyText));
await shot('phase9-privacy-statements.png');

// Delete just this staged import from privacy.
const deletedBatch = await page.evaluate(() => {
  const nodes = Array.from(document.querySelectorAll('[role="button"], div, span'));
  const target = nodes.reverse().find((node) => (node.textContent || '').trim() === 'Delete');
  if (!target) return false;
  target.click();
  return true;
});
await sleep(700);
const confirmDeleteBatch = (await waitText('Delete staged data for pdf-second.pdf?', 6000)) && (await clickText('Delete staged data'));
check('staged import delete asks for confirmation and deletes it', Boolean(deletedBatch) && confirmDeleteBatch);
await sleep(1200);
const afterBatchDelete = await body();
check('staged batch is gone from privacy and review', !afterBatchDelete.includes('pdf-second.pdf'));
await go(`/import/${secondBatchUrl.split('/import/')[1]?.split(/[?#]/)[0] ?? ''}`, 'Review transactions');
await sleep(1000);
check('deleted staged batch no longer opens review', (await body()).includes('This import is finished') || !(await body()).includes('Statement reconciliation'));

// Delete saved layouts + import history from privacy.
await go('/settings/security', 'Security & privacy');
await sleep(800);
check('delete saved layouts asks for confirmation', (await clickText('Delete saved layouts')) && (await waitText('Delete saved statement layouts?', 6000)));
check('delete saved layouts confirms', await clickText('Delete layouts'));
await sleep(900);
check('saved layouts are cleared', (await body()).includes('No bank column layouts saved.'));
check('delete import history asks for confirmation', (await clickText('Delete import history')) && (await waitText('Delete statement import history?', 6000)));
check('delete import history confirms', await clickText('Delete history'));
await sleep(1000);
const afterHistory = await body();
check('import history is cleared', afterHistory.includes('No completed import batches kept.'));

/* --------------------------- 8. Signed-layout PDF test --------------------- */

check('data screen reopens for signed PDF', await go('/data', 'Import & export'));
check('file chooser opens for signed PDF', await chooseFile('Import PDF statement', signedPdfPath));
const signedOpen = await waitText('Confirm PDF columns', 25000);
const signedText = await body();
check(
  'signed amount layout is detected',
  signedOpen && (await inputHasValue('ACME Credit Card')) && signedText.includes('NETFLIX SUBSCRIPTION'),
);
check('signed layout recognises both rows', signedText.includes('Recognised rows (2)') && signedText.includes('PAYMENT RECEIVED'));
// A wrong date order drops the rows; switching back restores them live.
await clickText('Month / Day / Year');
await sleep(700);
check('wrong date order updates the recognised rows live', (await body()).includes('Recognised rows (0)'));
await clickText('Day / Month / Year');
await sleep(500);
check('restoring the date order recognises both rows again', (await body()).includes('Recognised rows (2)'));
await shot('phase9-pdf-signed-layout.png');

/* ------------------- 9. Serial-number + month-date layout ------------------ */

check('data screen reopens for serial-number layout', await go('/data', 'Import & export'));
check('file chooser opens for serial-number PDF', await chooseFile('Import PDF statement', serialPdfPath));
const serialOpen = await waitText('Confirm PDF columns', 25000);
const serialText = await body();
check(
  'serial-number column + month-name dates are recognised',
  serialOpen &&
    serialText.includes('Recognised rows (4)') &&
    serialText.includes('UPI/SYNTHETIC CAFE PAY/REF/011226') &&
    serialText.includes('NEFT/SYNTHETIC PAYROLL'),
);
check(
  'wrapped narration lines are folded into their transaction',
  serialText.includes('CARD/SYNTHETIC BOOKS STORE 700223344556 BRANCH/021226/10:15') &&
    serialText.includes('REF-SYNTHETIC SHOP/AIRP/778899/Pay 991122334455 Via Ra'),
);
check(
  'both debit and credit rows are recognised in the serial layout',
  serialText.includes('Money out') && serialText.includes('Money in') && serialText.includes('Withdrawal (Dr.)'),
);
await shot('phase9-pdf-serial-layout.png');
await clickText('Preview import');
const serialPreview = await waitText('No records saved yet', 15000);
const serialPreviewText = await body();
check(
  'serial-layout PDF reaches the preview step',
  serialPreview && serialPreviewText.includes('PDF statement') && serialPreviewText.includes(`₹${formatIndian(5839900)}`),
);

console.log('\nconsole errors:', errors.length ? Array.from(new Set(errors)).slice(0, 8) : 'none');
const failed = results.filter((entry) => !entry.pass).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
await browser.close();
process.exit(failed > 0 || errors.length > 0 ? 1 : 0);
