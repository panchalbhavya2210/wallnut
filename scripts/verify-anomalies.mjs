// End-to-end verification for anomaly + paycheck detection on the exported web build.
//
//   node scripts/verify-anomalies.mjs [baseUrl]
//
// The synthetic demo seed has a stable monthly salary (₹60,000 on the 1st) and
// six months of category/merchant spending, so the Financial Inbox should carry:
//   • up to three "spending is up" suggestions vs the 3-month average (latest
//     completed cycle, November 2026 in the seeded run)
//   • one "Kotak Salary Credit looks like your paycheck" information item
//   • an anomaly's View action opens the merchant detail
//   • no money or percentages inside the anomaly/paycheck detail text (privacy-safe)
//   • zero console/page errors
// Screenshot: inbox-anomalies-paycheck.png.
import { existsSync, mkdirSync } from 'node:fs';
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

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const results = [];
const check = (label, pass, detail = '') => {
  results.push({ label, pass });
  console.log(`${pass ? '✓' : '✗'} ${label}${detail ? ` — ${detail}` : ''}`);
};

const browser = await puppeteer.launch({
  executablePath,
  headless: true,
  args: ['--window-size=500,900', '--disable-gpu', '--no-first-run', '--disable-extensions'],
  defaultViewport: null,
});
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text());
});

const text = () => page.evaluate(() => document.body.innerText || '');
const url = () => page.url();
async function waitText(needle, timeout = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if ((await text()).includes(needle)) return true;
    await sleep(250);
  }
  return false;
}
async function go(path, marker) {
  await page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  const ok = marker ? await waitText(marker, 30000) : true;
  await sleep(1800);
  return ok;
}
async function shot(name) {
  await page.screenshot({ path: join(root, 'screenshots', name) });
}
async function clickText(needle, { last = false } = {}) {
  const ok = await page.evaluate(
    (value, preferLast) => {
      const matches = Array.from(document.querySelectorAll('div, span, p')).filter((node) => {
        if ((node.textContent || '').trim() !== value) return false;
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
    needle,
    last,
  );
  await sleep(700);
  return ok;
}

try {
  await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 90000 });
  check('app boots', await waitText('Net worth', 45000));
  await sleep(1800);

  check('inbox opens', await go('/inbox', 'attention'));
  check('paycheck item renders', await waitText('looks like your paycheck', 15000));
  await sleep(600);
  const inbox = await text();

  check('paycheck names the detected salary stream', inbox.includes('Kotak Salary Credit looks like your paycheck'));
  check(
    'paycheck explains detection and next expected date',
    inbox.includes('Monthly income detected') && inbox.includes('next expected around'),
  );
  check('paycheck item sits in Information alongside upcoming bills', /Information/.test(inbox));

  const anomalyMatches = inbox.match(/([A-Za-z0-9 .&'-]+) spending is up/g) ?? [];
  check('anomaly suggestions appear for the completed cycle', anomalyMatches.length >= 1 && anomalyMatches.length <= 3, `${anomalyMatches.length}`);
  check('anomaly copy cites the 3-month average and a month', inbox.includes('Well above the 3-month average in'));
  const anomalyLines = (inbox.match(/Well above the 3-month average[^\n]*/g) ?? []);
  check(
    'anomaly detail text carries no money figures or percentages',
    anomalyLines.length > 0 && anomalyLines.every((line) => !/[₹%]/.test(line)),
    anomalyLines[0] ?? 'none',
  );
  const paycheckDetail = (inbox.match(/Monthly income detected[^\n]*/) ?? [''])[0];
  check(
    'paycheck detail carries no money figures or percentages',
    paycheckDetail.length > 0 && !/[₹%]/.test(paycheckDetail),
    paycheckDetail,
  );
  await shot('inbox-anomalies-paycheck.png');

  // The first visible View button belongs to the top anomaly (largest increase).
  const firstName = anomalyMatches[0]?.replace(/ spending is up$/, '') ?? '';
  check('top anomaly View action is clickable', await clickText('View'));
  let merchantUrl = '';
  for (let attempt = 0; attempt < 60; attempt++) {
    if (url().includes('/merchant/')) {
      merchantUrl = url();
      break;
    }
    await sleep(250);
  }
  await sleep(1400);
  const merchantText = await text();
  check('anomaly View opens a merchant detail route', merchantUrl.includes('/merchant/'), merchantUrl);
  check(
    'merchant detail renders the anomaly merchant',
    firstName.length > 0 &&
      decodeURIComponent(merchantUrl).toLowerCase().includes(firstName.toLowerCase()) &&
      merchantText.toLowerCase().includes(firstName.toLowerCase()) &&
      merchantText.includes('where you spent'),
  );

  check('no console or page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (error) {
  console.error(`Verification failed: ${error instanceof Error ? error.stack ?? error.message : error}`);
  results.push({ label: 'unexpected error', pass: false });
} finally {
  await browser.close();
}

const failed = results.filter((result) => !result.pass);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length > 0) {
  console.error(`Failed: ${failed.map((result) => result.label).join('; ')}`);
  process.exit(1);
}
console.log('Anomaly + paycheck detection verified');
