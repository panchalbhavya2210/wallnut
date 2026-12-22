// End-to-end verification for Safe-to-Spend v2 + forecast warnings (web build).
//
//   node scripts/verify-safe-to-spend.mjs [baseUrl]
//
// Uses the synthetic demo seed:
//   • Home Safe to spend focal shows the calculation sheet with the v2 rows
//   • Settings → Finance sets an Emergency reserve (persists across reload)
//   • Home breakdown adds the Emergency reserve deduction and shortfall copy
//   • Outlook "How it adds up" shows Emergency reserve + Credit-card payments due
//   • ForecastCard shows the balance timeline and a calm reserve-dip warning
//   • Cash flow report shares the same ForecastCard warning
//   • Resetting the reserve to 0 clears the warning and restores a positive figure
//   • zero console/page errors
// Screenshots: safe-to-spend-sheet.png, safe-to-spend-home-reserve.png,
// safe-to-spend-outlook-warning.png, safe-to-spend-cashflow-warning.png.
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
  await sleep(1600);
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
  await sleep(600);
  return ok;
}
async function clickAriaLabel(label) {
  const ok = await page.evaluate((value) => {
    const matches = Array.from(document.querySelectorAll(`[aria-label="${value}"]`)).filter((node) => {
      const rect = node.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
    const target = matches[matches.length - 1];
    if (!target) return false;
    target.click();
    return true;
  }, label);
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
  await sleep(700);
  return ok;
}

try {
  /* 1 — baseline Home + calculation sheet */
  await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 90000 });
  check('app boots to Home', await waitText('Safe to spend', 45000));
  await sleep(2200);
  const homeText = await text();
  check('Home focal shows safe to spend with payday boundary', homeText.includes('Until Kotak Salary Credit'));
  check('Home focal offers View calculation', homeText.includes('View calculation'));
  check('Home focal shows per-day figure', homeText.includes('per day'));
  check('reserve/shortfall copy is absent with no reserve set', !homeText.includes('Emergency reserve and commitments cover'));

  check('calculation opens', await clickText('View calculation'));
  check('sheet renders', await waitText('Safe to spend calculation', 10000));
  await sleep(600);
  const sheetText = await text();
  check(
    'sheet lists the breakdown rows with values',
    sheetText.includes('Available cash') && sheetText.includes('Budget commitments'),
  );
  check('zero-value deduction rows are hidden in the sheet', !sheetText.includes('Upcoming bills'));
  check('zero reserve/card rows are hidden in the sheet', !sheetText.includes('Emergency reserve'));
  await shot('safe-to-spend-sheet.png');
  check('sheet closes', await clickAriaLabel('Close'));
  check('sheet is gone', await waitGone('Safe to spend calculation', 10000));

  /* 2 — set an emergency reserve in Settings → Finance */
  check('finance settings open', await go('/settings/finance', 'Emergency reserve'));
  check('emergency reserve input exists', await setInputByLabel('Emergency reserve', '500000'));
  const financeText = await text();
  check('finance screen explains the reserve', financeText.includes('Protected buffer kept out of Safe to spend'));
  await sleep(900);

  // Reload Home to prove the setting persisted (SQLite).
  await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 60000 });
  check('Home reloads with persisted settings', await waitText('Safe to spend', 40000));
  await sleep(2200);
  const reservedHome = await text();
  check('focal shortfall copy appears when reserve covers cash', reservedHome.includes('Emergency reserve and commitments cover'));
  check('safe to spend drops to zero', reservedHome.includes('₹0'));
  check('View calculation still reachable', reservedHome.includes('View calculation'));
  await clickText('View calculation');
  check('reserved calculation opens', await waitText('Safe to spend calculation', 10000));
  await sleep(600);
  const reservedSheet = await text();
  check(
    'sheet now includes the emergency reserve deduction',
    reservedSheet.includes('Emergency reserve') && reservedSheet.includes('₹5,00,000'),
  );
  await shot('safe-to-spend-home-reserve.png');
  await clickAriaLabel('Close');
  await waitGone('Safe to spend calculation', 8000);

  /* 3 — Outlook shows the v2 breakdown, timeline and reserve warning */
  check('outlook opens', await go('/reports/outlook', 'How it adds up'));
  const outlookText = await text();
  check('Outlook adds the emergency reserve row', outlookText.includes('Emergency reserve') && outlookText.includes('₹5,00,000'));
  check('Outlook shows credit-card payments due row', outlookText.includes('Credit-card payments due'));
  check('Outlook focal copy mentions the reserve', outlookText.includes('after your reserve'));
  check(
    'Outlook reserve-dip warning is present',
    outlookText.includes('Projected balance dips below reserve') && outlookText.includes('emergency reserve around'),
  );
  check('Outlook warning copy never says "run out"', !outlookText.toLowerCase().includes('run out'));
  check('Forecast shows the balance outlook timeline', outlookText.includes('Balance outlook') && outlookText.includes('today'));
  check('Forecast shows month-end estimate', outlookText.includes('month end estimate') || outlookText.includes('scheduled + estimate'));
  check('Forecast labels the estimate line', outlookText.includes('Expected spending') || outlookText.includes('no scheduled items yet'));
  await shot('safe-to-spend-outlook-warning.png');

  /* 4 — Cash flow report shares the same ForecastCard warning */
  check('cash flow opens', await go('/reports/cashflow', 'Forecast to month end'));
  const cashflowText = await text();
  check('cash flow shows the same reserve warning', cashflowText.includes('Projected balance dips below reserve'));
  check('cash flow shows the balance outlook', cashflowText.includes('Balance outlook'));
  await shot('safe-to-spend-cashflow-warning.png');

  /* 5 — reset the reserve to 0 and confirm warnings clear */
  check('finance reopens', await go('/settings/finance', 'Emergency reserve'));
  check('reserve input resets', await setInputByLabel('Emergency reserve', '0'));
  await sleep(900);
  await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 60000 });
  check('Home reloads after reset', await waitText('Safe to spend', 40000));
  await sleep(2200);
  const resetHome = await text();
  check('shortfall copy clears after reset', !resetHome.includes('Emergency reserve and commitments cover'));

  check('outlook reopens after reset', await go('/reports/outlook', 'How it adds up'));
  const resetOutlook = await text();
  check('forecast warning clears after reset', !resetOutlook.includes('Projected balance dips below reserve'));
  check('forecast timeline stays visible', resetOutlook.includes('Balance outlook'));
  check('Outlook still lists the zeroed reserve row', resetOutlook.includes('Emergency reserve'));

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
console.log('Safe-to-Spend v2 + forecast warnings verified');
