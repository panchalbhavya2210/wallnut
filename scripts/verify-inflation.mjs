// End-to-end verification for Personal Inflation (WALLN-13) on the web build.
//
//   node scripts/verify-inflation.mjs [baseUrl]
//
// Drives the synthetic demo seed (receipt price history + Netflix price rise):
//   • focal personal inflation, baseline/current basket cost and monthly impact
//   • confidence explanation (basket size, items, recurring bills, months)
//   • monthly basket-cost chart, category breakdown, biggest increases and
//     full item price history with 0% control items
//   • item price history bottom sheet (item rows and subscription rows)
//   • frequency vs average-cost spending decomposition
//   • Privacy Mode masks focal amount, list values, sheet values and chart
//   • zero console/page errors
// Screenshots: inflation-overview.png, inflation-item-sheet.png,
// inflation-privacy.png.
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
async function waitText(needle, timeout = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if ((await text()).includes(needle)) return true;
    await sleep(250);
  }
  return false;
}
async function waitGone(needle, timeout = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (!(await text()).includes(needle)) return true;
    await sleep(250);
  }
  return false;
}
async function go(path, marker) {
  await page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  const ok = marker ? await waitText(marker, 30000) : true;
  await sleep(1700);
  return ok;
}
async function shot(name) {
  await page.screenshot({ path: join(root, 'screenshots', name) });
}
async function clickText(needle, { last = true } = {}) {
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
async function clickLabel(label) {
  const ok = await page.evaluate((value) => {
    const nodes = Array.from(document.querySelectorAll(`[aria-label="${value}"]`)).filter((node) => {
      const rect = node.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
    const target = nodes[nodes.length - 1];
    if (!target) return false;
    target.scrollIntoView({ block: 'center' });
    target.click();
    return true;
  }, label);
  await sleep(700);
  return ok;
}

try {
  /* 1 — overview */
  check('app boots', await (async () => {
    await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 90000 });
    const ok = await waitText('Net worth', 45000);
    await sleep(1900);
    return ok;
  })());
  check('personal inflation opens', await go('/inflation', 'How this is measured'));
  const overview = await text();

  check('focal shows personal inflation percent', overview.includes('Personal inflation') && /15\.\d%|16%/.test(overview));
  check(
    'focal shows baseline → current basket cost',
    overview.includes('Baseline basket ₹1,778 → ₹2,062 a month'),
  );
  check('focal states the monthly cost impact', overview.includes('costs about ₹284 more a month'));
  check('confidence is high with the seeded basket', overview.includes('High confidence'));
  check(
    'explanation lists tracked prices, items and bills',
    overview.includes('Weighted basket of 8 tracked prices') &&
      overview.includes('6 item prices from shopping lists/receipts') &&
      overview.includes('2 recurring bills') &&
      overview.includes('across 6 months'),
  );
  check('explanation separates prices from quantities', overview.includes('reflects prices, not buying more'));

  check('basket cost chart renders', overview.includes('Cost of your baseline basket') && overview.includes('Monthly cost of the same basket'));
  check('chart labels baseline and range', overview.includes('Baseline ₹1,778') && /July 2026: ₹1,778/.test(overview));

  check('category breakdown renders', overview.includes('By category') && overview.includes('Subscriptions') && overview.includes('Food & Dining') && overview.includes('Personal'));
  check('category rows show percent and monthly impact', overview.includes('19.5%') && overview.includes('+₹150') && overview.includes('+₹84') && overview.includes('+₹50'));

  check('biggest price increases section renders', overview.includes('Biggest price increases'));
  check('Netflix price rise is shown', overview.includes('Netflix') && overview.includes('₹649 → ₹799') && overview.includes('23.1%'));
  check('Haircut and Coffee rises are shown', overview.includes('₹150 → ₹200') && overview.includes('₹250 → ₹280'));
  check('item price history includes unchanged control items', overview.includes('Item price history') && overview.includes('Dish Soap') && overview.includes('Spotify'));
  check('Milk and Eggs price changes render', overview.includes('₹60 → ₹66') && overview.includes('₹80 → ₹90'));
  await shot('inflation-overview.png');

  /* 2 — spending decomposition */
  check('frequency vs average cost section renders', /Spending: frequency vs average cost/.test(overview));
  check(
    'decomposition rows render',
    overview.includes('Spending change vs 3-month average') &&
      overview.includes('From buying less often') &&
      overview.includes('From higher average cost'),
  );
  check('decomposition cites baseline months', overview.includes('Compared with August 2026, September 2026, October 2026'));
  check('decomposition explains it complements the basket', overview.includes('complements the unit-price basket'));

  /* 3 — item price history sheet (item + subscription) */
  check('item row opens price history sheet', await clickText('Haircut', { last: true }));
  check('item sheet renders', await waitText('Price history', 10000));
  await sleep(500);
  const itemSheet = await text();
  check('item sheet shows current and earlier price', itemSheet.includes('Current price') && itemSheet.includes('₹200') && itemSheet.includes('Earlier price') && itemSheet.includes('₹150'));
  check('item sheet shows quantity and monthly impact', itemSheet.includes('Monthly quantity') && itemSheet.includes('1/month') && itemSheet.includes('Monthly cost impact'));
  check('item sheet explains its receipt source', /Based on \d+ recorded purchases? from shopping lists and receipts\./.test(itemSheet));
  await shot('inflation-item-sheet.png');
  check('item sheet closes', await clickLabel('Close'));
  check('sheet is gone', await waitGone('Current price', 10000));

  check('subscription row opens price history sheet', await clickText('Netflix', { last: false }));
  check('subscription sheet renders', await waitText('Price history', 10000));
  await sleep(500);
  const subSheet = await text();
  check('subscription sheet shows monthly prices and charges source', subSheet.includes('Current monthly price') && subSheet.includes('₹799') && subSheet.includes('Earlier monthly price') && subSheet.includes('Based on 6 matching charges'));
  check('subscription sheet closes', await clickLabel('Close'));
  await waitGone('Current monthly price', 10000);

  /* 4 — Privacy Mode masks amounts, percentages and the chart */
  check('home opens for privacy', await go('/', 'Safe to spend'));
  check('privacy on', await clickLabel('Hide amounts'));
  check('inflation opens with privacy on', await go('/inflation', 'How this is measured'));
  await sleep(700);
  const masked = await text();
  check('privacy masks focal percentages and amounts', masked.includes('••••') && !masked.includes('₹'));
  check('privacy shows masked supporting copy', masked.includes('Amounts hidden while privacy mode is on.'));
  check('privacy masks the chart', masked.includes('Amounts hidden'));
  check('privacy still shows confidence counts', masked.includes('High confidence') && masked.includes('8 tracked prices'));
  await shot('inflation-privacy.png');
  await go('/', 'Safe to spend');
  await clickLabel('Show amounts');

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
console.log('Personal inflation verified');
