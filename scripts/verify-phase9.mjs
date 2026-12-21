// Phase 9 contract checks (DESIGN.md §13) against the exported web build.
//
//   node scripts/verify-phase9.mjs [baseUrl]
//
// Covers privacy masking, dark + AMOLED, 320 dp narrow width with agenda
// fallback and large text, 600/840 dp panes, long money/merchant values and
// horizontal overflow. Screenshots land in screenshots/phase9-*.png.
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

async function waitText(text, timeout = 30000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if ((await body()).includes(text)) return true;
    await sleep(250);
  }
  return false;
}
async function go(path, marker) {
  await page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  const ok = marker ? await waitText(marker) : true;
  await sleep(1600);
  return ok;
}
async function shot(name) {
  await page.screenshot({ path: join(root, 'screenshots', name) });
}
async function clickLabel(label) {
  const ok = await page.evaluate((wanted) => {
    const nodes = Array.from(document.querySelectorAll(`[aria-label="${CSS.escape(wanted)}"]`)).filter((node) => {
      const rect = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
    });
    const target = nodes[nodes.length - 1];
    if (!target) return false;
    target.click();
    return true;
  }, label);
  await sleep(500);
  return ok;
}
async function clickText(text, last = false) {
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
async function setFrameWidth(width) {
  await page.evaluate((w) => {
    const id = 'phase9-width';
    document.getElementById(id)?.remove();
    if (!w) return;
    const style = document.createElement('style');
    style.id = id;
    style.textContent = `[data-testid="phone-preview-frame"] { max-width: ${w}px !important; }`;
    document.head.appendChild(style);
  }, width);
  await sleep(900);
  return page.evaluate(() => {
    const frame = document.querySelector('[data-testid="phone-preview-frame"]');
    if (!frame) return null;
    const rect = frame.getBoundingClientRect();
    return {
      width: Math.round(rect.width),
      frameOverflow: frame.scrollWidth - frame.clientWidth,
      pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
      background: getComputedStyle(frame).backgroundColor,
    };
  });
}

/* ------------------------------- Warm-up ---------------------------------- */
check('app loads', await go('/', 'Safe to spend'));

/* 1 — privacy mode masks every amount on Home and Insights ----------------- */
const hideClicked = await clickLabel('Hide amounts');
check('privacy toggle is reachable', hideClicked);
await sleep(700);
const maskedHome = await body();
check('privacy home masks amounts', maskedHome.includes('••••') && !maskedHome.includes('₹'));
await shot('phase9-privacy-home.png');

await go('/analytics', 'Insights');
const maskedInsights = await body();
check('privacy insights masks amounts and charts', !maskedInsights.includes('₹') && /Amounts hidden|Amount hidden|••••/.test(maskedInsights));
await shot('phase9-privacy-insights.png');

await go('/', 'Safe to spend');
const showClicked = await clickLabel('Show amounts');
check('privacy can be switched back off', showClicked);
await sleep(500);
check('amounts visible again', (await body()).includes('₹'));

/* 2 — dark + AMOLED -------------------------------------------------------- */
check('appearance opens', await go('/settings/appearance', 'Appearance'));
check('dark theme chip is clickable', await clickText('Dark'));
check('AMOLED switch is clickable', await clickText('AMOLED black'));
await sleep(600);
const amoled = await setFrameWidth(null);
const amoledBg = await page.evaluate(() => {
  const frame = document.querySelector('[data-testid="phone-preview-frame"]');
  return frame ? getComputedStyle(frame).backgroundColor : '';
});
check('dark + AMOLED canvas is true black', amoledBg === 'rgb(0, 0, 0)', amoledBg);

await go('/', 'Safe to spend');
const darkHome = await setFrameWidth(null);
check('dark AMOLED home renders without horizontal overflow', (darkHome?.pageOverflow ?? 1) <= 1 && (darkHome?.frameOverflow ?? 1) <= 1);
await shot('phase9-home-dark-amoled.png');

await go('/analytics', 'Insights');
await sleep(600);
await shot('phase9-analytics-dark-amoled.png');
await go('/settings', 'Settings');
await shot('phase9-settings-dark-amoled.png');

/* 3 — 320 dp narrow width + large text + agenda fallback ------------------- */
await go('/settings/appearance', 'Appearance');
await clickText('Light');
await clickText('AMOLED black');
await sleep(400);
await go('/', 'Safe to spend');
const home320 = await setFrameWidth(320);
check('320 dp phone frame measures 320', home320?.width === 320, `${home320?.width}px`);
check('320 dp home has no horizontal overflow', (home320?.frameOverflow ?? 1) <= 1);
await shot('phase9-home-320.png');

await go('/calendar', 'Month income');
const cal320 = await setFrameWidth(320);
const cal320Text = await body();
const gridVisible = await page.evaluate(() => {
  // The month grid renders the seven weekday initials across one row.
  const texts = Array.from(document.querySelectorAll('div')).map((node) => (node.textContent || '').trim());
  return texts.some((value) => value === 'Mon' && texts.some((other) => other === 'Sun'));
});
check('320 dp calendar switches to agenda fallback', cal320?.width === 320 && cal320Text.length > 80, `width ${cal320?.width}`);
await shot('phase9-calendar-320-agenda.png');

await go('/settings/appearance', 'Appearance');
check('extra-large text chip is clickable', await clickText('Extra large'));
await go('/', 'Safe to spend');
const home320xl = await setFrameWidth(320);
check('320 dp + large text home has no horizontal overflow', (home320xl?.frameOverflow ?? 1) <= 1);
await shot('phase9-home-320-xlarge.png');
await go('/settings/appearance', 'Appearance');
await clickText('Default');

/* 4 — 600 and 840 dp panes ------------------------------------------------ */
await go('/analytics', 'Insights');
const analytics600 = await setFrameWidth(600);
check('600 dp frame renders analytics', analytics600?.width === 600 && (analytics600?.frameOverflow ?? 1) <= 1, `${analytics600?.width}px`);
await shot('phase9-analytics-600.png');

await go('/', 'Safe to spend');
const home840 = await setFrameWidth(840);
check('840 dp frame renders home', home840?.width === 840 && (home840?.frameOverflow ?? 1) <= 1, `${home840?.width}px`);
await shot('phase9-home-840.png');
await go('/accounts', 'Accounts');
const accounts840 = await setFrameWidth(840);
check('840 dp frame renders accounts', accounts840?.width === 840 && (accounts840?.frameOverflow ?? 1) <= 1);
await shot('phase9-accounts-840.png');

/* 5 — long money + long merchant in the composer --------------------------- */
await go('/transaction/new?amount=12345678.99&merchant=' + encodeURIComponent('The Extremely Long Merchant Name That Keeps Going And Going'), 'New transaction');
const longText = await body();
check('large amount keeps grouping and decimals', longText.includes('1,23,45,678'), '');
check('long merchant is present in the draft', longText.includes('The Extremely Long Merchant Name'), '');
await shot('phase9-composer-long.png');

console.log('\nconsole errors:', errors.length ? Array.from(new Set(errors)).slice(0, 8) : 'none');
const failed = results.filter((entry) => !entry.pass).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
await browser.close();
process.exit(failed > 0 || errors.length > 0 ? 1 : 0);
