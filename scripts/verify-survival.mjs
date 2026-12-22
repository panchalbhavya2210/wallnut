// End-to-end verification for Financial Survival Mode (WALLN-16) on the web build.
//
//   node scripts/verify-survival.mjs [baseUrl]
//
// Drives the synthetic demo seed (accessible cash ₹1,96,429; current-lifestyle
// burn ₹54,848.33/mo → 107 days; essentials only ₹27,678/mo → 212 days;
// reduced spending ₹42,540.30/mo → 138 days):
//   • drawer entry opens /survival from Home
//   • focal remaining days, depletion date, emergency fund progress, profile
//     comparison, depletion chart, suggestions and classification render
//   • profile selector switches profiles; Custom sliders recompute live and
//     persist across reload; Current lifestyle restores
//   • classifying Fuel as Essential changes essential spending and essentials
//     runway, persists across reload, and switching back restores defaults
//   • optional Survival Mode widget can be added from the dashboard library and
//     renders on Home
//   • Privacy Mode masks days, dates, amounts, suggestions, chart and widget
//   • zero console/page errors
// Screenshots: survival-overview.png, survival-essentials.png,
// survival-widget-home.png, survival-privacy.png.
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
async function clickLabel(label, { exact = true, last = true } = {}) {
  const ok = await page.evaluate(
    (value, isExact, preferLast) => {
      const nodes = Array.from(document.querySelectorAll('[aria-label]')).filter((node) => {
        const name = node.getAttribute('aria-label') || '';
        if (isExact ? name !== value : !name.startsWith(value)) return false;
        const rect = node.getBoundingClientRect();
        const style = getComputedStyle(node);
        return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
      });
      const target = preferLast ? nodes[nodes.length - 1] : nodes[0];
      if (!target) return false;
      target.scrollIntoView({ block: 'center' });
      target.click();
      return true;
    },
    label,
    exact,
    last,
  );
  await sleep(700);
  return ok;
}
async function setCategoryBucket(categoryName, bucketLabel) {
  const ok = await page.evaluate(
    (name, label) => {
      const nodes = Array.from(document.querySelectorAll('div, span, p')).filter(
        (node) => (node.textContent || '').trim() === name && node.children.length === 0,
      );
      for (const node of nodes) {
        let el = node;
        for (let depth = 0; depth < 10 && el; depth++) {
          el = el.parentElement;
          if (!el) break;
          const buttons = Array.from(el.querySelectorAll('[role="button"][aria-label]'));
          const labels = new Set(buttons.map((button) => button.getAttribute('aria-label')));
          if (
            labels.has('Essential') &&
            labels.has('Flexible') &&
            labels.has('Discretionary') &&
            buttons.length <= 5
          ) {
            const target = buttons.find((button) => button.getAttribute('aria-label') === label);
            if (!target) continue;
            target.scrollIntoView({ block: 'center' });
            target.click();
            return true;
          }
        }
      }
      return false;
    },
    categoryName,
    bucketLabel,
  );
  await sleep(1000);
  return ok;
}
async function reloadWith(marker) {
  await page.reload({ waitUntil: 'domcontentloaded' });
  const ok = await waitText(marker, 25000);
  await sleep(1900);
  return ok;
}

try {
  await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 90000 });
  check('app boots', await waitText('Net worth', 45000));
  await sleep(1900);

  /* 1 — drawer entry opens Survival mode */
  check('drawer menu opens', await clickLabel('Open menu'));
  const drawerOpen = await waitText('Survival mode', 6000);
  check('drawer lists Survival mode', drawerOpen);
  check('drawer entry navigates to /survival', await clickLabel('Survival mode, How long cash lasts without income'));
  let onSurvival = false;
  for (let attempt = 0; attempt < 40; attempt++) {
    if (url().includes('/survival')) {
      onSurvival = true;
      break;
    }
    await sleep(250);
  }
  check('survival route reached', onSurvival, url());
  check('survival headline renders', await waitText('You can sustain yourself for', 25000));
  await sleep(1500);

  /* 2 — populated screen */
  const overview = await text();
  check('focal shows remaining days', overview.includes('You can sustain yourself for') && overview.includes('107 days'));
  check('focal shows depletion date and monthly burn', /Estimated depletion around \d+ \w+ · ₹54,848\.33\/month/.test(overview));
  check(
    'focal compares essentials and reduced profiles',
    overview.includes('Switching to essentials-only spending could extend this to 212 days; reduced spending to 138 days.'),
  );
  check('focal states accessible cash, burn and no future income', overview.includes('Accessible cash ₹1,96,429') && overview.includes('₹1,828.28 a day') && overview.includes('No future income counted.'));
  check('emergency fund section shows target and progress', overview.includes('Emergency fund progress') && overview.includes('Essential monthly spending') && overview.includes('6-month essentials target') && overview.includes('₹1,66,068') && overview.includes('118% of target · covers 7.1 months of essentials.'));
  check('accessible cash explanation excludes investments', overview.includes('investments, insurance and unused credit limits are excluded'));
  check('profiles at a glance lists all four profiles', overview.includes('Profiles at a glance') && overview.includes('100% essential · 100% flexible · 100% discretionary') && overview.includes('100% essential · 70% flexible · 50% discretionary') && overview.includes('100% essential · 0% flexible · 0% discretionary'));
  check('profile comparison shows runway and burn', overview.includes('107 days') && overview.includes('138 days') && overview.includes('212 days') && overview.includes('₹42,540.30/mo') && overview.includes('₹27,678/mo'));
  check('balance depletion chart renders with readout', overview.includes('Balance depletion') && /Hits zero around \d+ \w+/.test(overview) && overview.includes('Projected accessible cash') && /reaches zero after about 107 days \(/.test(overview));
  check('suggestions list profile switches and cuts', overview.includes('Ways to stretch it') && overview.includes('Switch to reduced spending') && overview.includes('frees ₹12,308.03 a month, adding about 31 days.') && overview.includes('Try essentials only') && overview.includes('frees ₹27,170.33 a month, adding about 105 days.') && overview.includes('Pause Electronics') && overview.includes('Pause Travel'));
  check('classification lists categories with buckets', overview.includes('Classify your expenses') && overview.includes('Rent') && overview.includes('Groceries') && overview.includes('Electronics') && overview.includes('Fuel') && overview.includes('Essential') && overview.includes('Flexible') && overview.includes('Discretionary'));
  check('assumptions explain 30-day month and no future income', overview.includes('3-month average') && overview.includes('30-day month and no future income') && overview.includes('These are estimates, not predictions.'));
  await shot('survival-overview.png');

  /* 3 — profile selector + custom sliders + persistence */
  check('essentials-only chip is clickable', await clickLabel('Essentials only'));
  await sleep(900);
  const essentials = await text();
  check('essentials-only updates focal to 212 days', essentials.includes('212 days') && essentials.includes('₹27,678/month'));
  check('essentials-only supporting compares other profiles', essentials.includes('Reduced spending would last 138 days; current lifestyle 107 days.'));
  await shot('survival-essentials.png');
  check('reduced spending chip is clickable', await clickLabel('Reduced spending'));
  await sleep(900);
  const reduced = await text();
  check('reduced spending updates focal to 138 days', reduced.includes('You can sustain yourself for') && reduced.includes('138 days') && reduced.includes('₹42,540.30/month'));
  check('custom chip is clickable', await clickLabel('Custom'));
  check('custom profile reveals retention sliders', await waitText('Flexible spending kept', 6000) && (await text()).includes('Discretionary spending kept'));
  check('custom sliders default to 70% and 50%', (await text()).includes('70%') && (await text()).includes('50%'));
  check('flexible slider decrease works', await clickLabel('Decrease Flexible spending kept'));
  check('flexible slider decrease works again', await clickLabel('Decrease Flexible spending kept'));
  await sleep(900);
  const customFlex = await text();
  check('custom 60/50 recomputes burn and days', customFlex.includes('60%') && customFlex.includes('₹41,901.73/month') && customFlex.includes('140 days'));
  check('discretionary slider increase works', await clickLabel('Increase Discretionary spending kept'));
  check('discretionary slider increase works again', await clickLabel('Increase Discretionary spending kept'));
  await sleep(900);
  const customBoth = await text();
  check('custom 60/60 recomputes burn and days', customBoth.includes('₹43,980.20/month') && customBoth.includes('133 days'));
  check('custom sliders persist across reload', await reloadWith('You can sustain yourself for'));
  const persisted = await text();
  check('persisted custom profile, values and runway survive reload', persisted.includes('Flexible spending kept') && persisted.includes('60%') && persisted.includes('133 days') && persisted.includes('₹43,980.20/month'));
  check('current lifestyle chip restores default profile', await clickLabel('Current lifestyle'));
  await sleep(900);
  const restored = await text();
  check('current lifestyle restores 107 days and hides sliders', restored.includes('107 days') && restored.includes('₹54,848.33/month') && !restored.includes('Flexible spending kept'));

  /* 4 — classification override + persistence */
  check('Fuel can be classified as Essential', await setCategoryBucket('Fuel', 'Essential'));
  await sleep(900);
  const reclassified = await text();
  check('classification updates essential monthly spending', reclassified.includes('₹31,428'));
  check('essentials-only chip clickable after override', await clickLabel('Essentials only'));
  await sleep(900);
  check('essentials runway reflects reclassified Fuel', (await text()).includes('187 days') && (await text()).includes('₹31,428/month'));
  check('classification persists across reload', await reloadWith('You can sustain yourself for'));
  check('persisted Fuel override survives reload', (await text()).includes('187 days'));
  check('Fuel can be restored to default Flexible', await setCategoryBucket('Fuel', 'Flexible'));
  await sleep(900);
  await clickLabel('Current lifestyle');
  await sleep(900);
  check('restored classification returns default essentials and runway', (await text()).includes('₹27,678') && (await text()).includes('107 days'));
  check('reset state persists across reload', await reloadWith('You can sustain yourself for'));
  check('default state after reload', (await text()).includes('107 days') && (await text()).includes('₹27,678'));

  /* 5 — optional dashboard widget */
  check('widget library opens', await go('/settings/dashboard', 'Available widgets'));
  const library = await text();
  check('library lists Survival Mode widget', library.includes('Survival Mode') && library.includes('How long accessible cash lasts without income'));
  check('Survival Mode widget can be added', await clickLabel('Add Survival Mode'));
  await sleep(900);
  check('home opens with added widget', await go('/', 'Safe to spend'));
  await sleep(1500);
  const homeText = await text();
  check('home renders Survival mode widget', homeText.includes('Survival mode') && homeText.includes('107 days') && homeText.includes('of accessible cash · essentials only 212 days'));
  await page.evaluate(() => {
    const node = Array.from(document.querySelectorAll('div, span, p')).find(
      (el) => (el.textContent || '').trim() === 'of accessible cash · essentials only 212 days',
    );
    node?.scrollIntoView({ block: 'center' });
  });
  await sleep(700);
  await shot('survival-widget-home.png');

  /* 6 — Privacy Mode */
  check('privacy toggle reachable on home', await clickLabel('Hide amounts'));
  await sleep(900);
  const privateHome = await text();
  check('privacy masks Survival mode widget', privateHome.includes('Survival mode') && privateHome.includes('Amounts hidden') && !privateHome.includes('of accessible cash · essentials only'));
  check('privacy survival opens', await go('/survival', 'You can sustain yourself for'));
  await sleep(800);
  const privateText = await text();
  check('privacy masks focal and supporting copy', privateText.includes('Amounts and runway estimates are hidden while privacy mode is on.') && privateText.includes('Hidden while privacy mode is on.'));
  check('privacy removes all currency symbols and amounts on screen', !privateText.includes('₹') && privateText.includes('••••'));
  check('privacy masks days and dates', !privateText.includes('107 days') && !privateText.includes('212 days') && !privateText.includes('138 days') && !/Estimated depletion around/.test(privateText));
  check('privacy masks emergency progress copy', privateText.includes('Amounts and progress are hidden while privacy mode is on.'));
  check('privacy masks chart plot, readout and data list', privateText.includes('Amounts hidden') && privateText.includes('Projection hidden while privacy mode is on.') && !privateText.includes('reaches zero after about'));
  check('privacy masks suggestion amounts and day gains', privateText.includes('frees •••• a month.') && !privateText.includes('adding about'));
  await shot('survival-privacy.png');
  check('home reopens to disable privacy', await go('/', 'Safe to spend'));
  check('privacy toggle reachable to show amounts', await clickLabel('Show amounts'));
  await sleep(800);
  check('survival amounts visible again after privacy off', await go('/survival', 'You can sustain yourself for'));
  await sleep(900);
  const visibleAgain = await text();
  check('survival unmasked after turning privacy off', visibleAgain.includes('107 days') && visibleAgain.includes('₹54,848.33/month') && visibleAgain.includes('₹1,96,429'));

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
console.log('Financial Survival Mode verified');
