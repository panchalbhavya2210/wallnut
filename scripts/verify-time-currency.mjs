// End-to-end verification for Time-based Currency (WALLN-15) on the web build.
//
//   node scripts/verify-time-currency.mjs [baseUrl]
//
// Drives the synthetic demo seed (detected salary ₹60,000 → 22×8 = 176 h →
// ₹340.91/hour):
//   • Settings → Time-based currency renders fields, preview and live formula
//   • sliders recompute the rate; commute hours persist across reload; manual
//     income switch + AmountField work; auto income restored
//   • /time focal working time, category breakdown Money/Working time toggle,
//     biggest purchases, calculation section; transaction detail shows work time
//   • Records rows show "≈ … work" below amounts
//   • disabling hides working time completely; re-enabling restores it
//   • Privacy Mode masks working time and amounts; widget/entry points present
//   • zero console/page errors
// Screenshots: time-settings.png, time-overview.png, time-category-money.png,
// time-records.png, time-privacy.png.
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
  await sleep(650);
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
  await sleep(650);
  return ok;
}
async function clickSwitch(titlePrefix) {
  const ok = await page.evaluate((prefix) => {
    const nodes = Array.from(document.querySelectorAll('[role="switch"]')).filter((node) => {
      if (!(node.getAttribute('aria-label') || '').startsWith(prefix)) return false;
      const rect = node.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
    const target = nodes[nodes.length - 1];
    if (!target) return false;
    target.scrollIntoView({ block: 'center' });
    target.click();
    return true;
  }, titlePrefix);
  await sleep(700);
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
  await sleep(500);
  return ok;
}

try {
  await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 90000 });
  check('app boots', await waitText('Net worth', 45000));
  await sleep(1900);

  /* 1 — settings page */
  check('settings hub shows time-based currency row', await go('/settings', 'Time-based currency'));
  const hub = await text();
  check('settings hub row is On by default', hub.includes('Time-based currency') && hub.includes('On'));
  check('settings page opens', await go('/settings/time', 'Effective hourly rate'));
  const settingsText = await text();
  check('settings page shows all fields', settingsText.includes('Show working time') && settingsText.includes('Calculate from salary transactions') && settingsText.includes('Working days per month') && settingsText.includes('Working hours per day') && settingsText.includes('Commuting hours per day') && settingsText.includes('Monthly work-related expenses'));
  check('auto income detects salary', settingsText.includes('Detected salary') && settingsText.includes('₹60,000'));
  check('default preview matches 22 days × 8h', settingsText.includes('176 hours a month') && settingsText.includes('₹340.91'));
  check('preview shows example purchase in working time', settingsText.includes('a ₹1,000 purchase equals about 2 hours 56 minutes of work'));
  check('formula is explained', settingsText.includes('Take-home income') && settingsText.includes('work-related expenses') && settingsText.includes('working days ×'));
  await shot('time-settings.png');

  /* 2 — work days slider + commute persistence */
  check('work days increase clickable', await clickLabel('Increase Working days per month'));
  await sleep(700);
  check('work days +1 recomputes hours and rate', (await text()).includes('184 hours a month'));
  check('work days decrease clickable', await clickLabel('Decrease Working days per month'));
  check('commute increase clickable', await clickLabel('Increase Commuting hours per day'));
  await sleep(900);
  const commuteText = await text();
  check('commute adds 22 hours to denominator', commuteText.includes('198 hours a month') && commuteText.includes('₹303.03'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  check('settings persist across reload', await waitText('Effective hourly rate', 25000));
  await sleep(1800);
  check('persisted commute + rate survive reload', (await text()).includes('198 hours a month') && (await text()).includes('₹303.03'));
  check('commute decrease restores default', await clickLabel('Decrease Commuting hours per day'));
  await sleep(700);
  check('back to 176 hours and ₹340.91', (await text()).includes('176 hours a month') && (await text()).includes('₹340.91'));

  /* 3 — manual income + work-related expenses */
  check('auto income switch toggles off', await clickSwitch('Calculate from salary transactions'));
  check('manual income field appears', await waitText('Monthly take-home income', 8000));
  check('manual income accepts input', await setInputByLabel('Monthly take-home income', '28000'));
  await sleep(800);
  const manualText = await text();
  check('manual income updates income source and rate', manualText.includes('Manual income') && manualText.includes('₹159.09') && manualText.includes('6 hours 17 minutes'));
  check('work-related expenses accepts input', await setInputByLabel('Monthly work-related expenses', '4000'));
  await sleep(800);
  check('work expenses reduce hourly rate', (await text()).includes('₹136.36'));
  check('auto income switch toggles back on', await clickSwitch('Calculate from salary transactions'));
  await sleep(900);
  const restored = await text();
  check('auto income restores detected salary', restored.includes('Detected salary') && restored.includes('₹60,000'));
  check('work expenses reset for clean default', await setInputByLabel('Monthly work-related expenses', '0'));
  await sleep(800);
  check('default rate restored', (await text()).includes('₹340.91'));

  /* 4 — Time & money screen */
  check('time screen opens', await go('/time', 'Working time by category'));
  const timeText = await text();
  check('focal shows cycle working time and hourly rate', timeText.includes('Working time this cycle') && /At ₹340\.91\/hour · 176 hours a month/.test(timeText));
  check('focal states total spending and long duration', /Spending ₹[\d,]+ this cycle \([^)]+\) equals \d+ hours? .* of work/.test(timeText));
  check('currency/time toggle renders', timeText.includes('Show category values as') && timeText.includes('Working time') && timeText.includes('Money'));
  check('category breakdown lists categories with work time', timeText.includes('Shopping') && timeText.includes('Food & Dining') && timeText.includes('Rent') && /\d+h(?: \d+m)?/.test(timeText));
  check('biggest purchases in work time render', timeText.includes('Biggest purchases in work time') && timeText.includes('Croma') && timeText.includes('54h 16m'));
  check('calculation section shows income source and rate', timeText.includes('How this is calculated') && timeText.includes('Detected salary') && timeText.includes('Effective hourly rate'));
  await shot('time-overview.png');

  check('toggle to Money works', await clickText('Money'));
  await sleep(900);
  const moneyText = await text();
  check('category values toggle to money with work-time meta', moneyText.includes('₹') && moneyText.includes('Working time by category'));
  await shot('time-category-money.png');
  check('toggle back to Working time works', await clickText('Working time'));
  await sleep(600);

  check('top purchase opens transaction detail', await clickText('Croma', { last: true }));
  let txUrl = '';
  for (let attempt = 0; attempt < 60; attempt++) {
    if (url().includes('/transaction/')) {
      txUrl = url();
      break;
    }
    await sleep(250);
  }
  check('transaction detail route opened', txUrl.includes('/transaction/'), txUrl);
  await sleep(1300);
  const detailText = await text();
  check('transaction detail shows working time below amount', detailText.includes('Croma') && /≈ \d+ hours? .* of work at your effective hourly rate/.test(detailText));

  /* 5 — Records rows */
  check('records opens', await go('/transactions', 'Transactions'));
  await sleep(2000);
  const recordsText = await text();
  const workLines = recordsText.match(/≈ \d+h(?: \d+m)? work/g) ?? [];
  check('transaction rows show working time below amounts', workLines.length > 0, workLines[0] ?? 'none');
  check('working time not shown on transfers', !/Transfer[\s\S]{0,80}≈ \d+h/.test(recordsText));
  await shot('time-records.png');

  /* 6 — disable completely, verify hidden, re-enable */
  check('settings opens to disable', await go('/settings/time', 'Effective hourly rate'));
  check('master switch turns off', await clickSwitch('Show working time'));
  check('disabled copy renders', await waitText('Working time is off', 8000));
  check('time screen shows disabled empty state', await go('/time', 'Working time is turned off'));
  check('records hides working time when off', await go('/transactions', 'Transactions'));
  await sleep(1800);
  check('no working time lines when disabled', !/≈ \d+h(?: \d+m)? work/.test(await text()));
  check('settings reopens', await go('/settings/time', 'Effective hourly rate'));
  check('master switch turns back on', await clickSwitch('Show working time'));
  check('enabled copy returns', await waitText('Working time is on — estimates below transaction amounts follow this hourly rate.', 8000));

  /* 7 — optional dashboard widget exists in the library */
  check('widget library lists Working Time', await go('/settings/dashboard', 'Working Time'));

  /* 8 — Privacy Mode */
  check('home opens for privacy', await go('/', 'Safe to spend'));
  check('privacy on', await clickLabel('Hide amounts'));
  check('records masks working time under privacy', await go('/transactions', 'Transactions'));
  await sleep(1800);
  const privateRecords = await text();
  check('privacy hides work-time lines on records', !/≈ \d+h(?: \d+m)? work/.test(privateRecords) && privateRecords.includes('••••'));
  check('privacy masks time screen', await go('/time', 'Working time by category'));
  await sleep(700);
  const privateTime = await text();
  check('time screen masks hours and amounts', privateTime.includes('••••') && !privateTime.includes('₹') && privateTime.includes('Amounts and working time are hidden while privacy mode is on.'));
  check('privacy masks settings preview', await go('/settings/time', 'Effective hourly rate'));
  await sleep(700);
  check('settings preview masks example working time', (await text()).includes('Amounts and working time are hidden while privacy mode is on.'));
  await shot('time-privacy.png');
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
console.log('Time-based currency verified');
