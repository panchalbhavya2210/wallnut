// End-to-end verification for Financial Autopsy (WALLN-14) on the web build.
//
//   node scripts/verify-autopsy.mjs [baseUrl]
//
// Drives the synthetic demo seed:
//   • default selected cycle (latest completed) vs 3-month average renders the
//     reconciled savings change, monthly summary, suggestions and waterfall
//   • waterfall bars have spoken labels; spending buckets and frequency drivers
//     render; merchant changes link to merchant detail
//   • expanding a factor card shows its explanation + largest transactions and
//     tapping a transaction opens transaction detail
//   • baseline toggle switches to previous month; month picker switches cycle
//   • Privacy Mode masks amounts, percentages, waterfall chart and factor text
//   • zero console/page errors
// Screenshots: autopsy-overview.png, autopsy-factor-expanded.png,
// autopsy-month-picker.png, autopsy-privacy.png.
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
  await sleep(650);
  return ok;
}
async function clickLabelPrefix(prefix) {
  const ok = await page.evaluate((wanted) => {
    const nodes = Array.from(document.querySelectorAll('[aria-label]')).filter((node) => {
      if (!(node.getAttribute('aria-label') || '').startsWith(wanted)) return false;
      const rect = node.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
    const target = nodes[nodes.length - 1];
    if (!target) return false;
    target.scrollIntoView({ block: 'center' });
    target.click();
    return true;
  }, prefix);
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

try {
  await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 90000 });
  check('app boots', await waitText('Net worth', 45000));
  await sleep(1900);

  /* 1 — overview */
  check('autopsy opens', await go('/autopsy', 'Contributing factors'));
  const overview = await text();
  check('title and subtitle render', overview.includes('Financial autopsy') && overview.includes('Why your savings moved'));
  check('selected cycle and baseline are stated', /All accounts · [A-Z][a-z]+ \d{4} \([^)]+\) compared with [A-Z][a-z]+ \d{4}/.test(overview));
  check('focal shows signed savings change and direction', overview.includes('Savings change vs usual') && /(You saved less than usual|You saved more than usual|Same as usual)/.test(overview));
  check('focal states exact reconciliation', overview.includes('Factors below add up exactly to the change.'));
  check(
    'monthly summary covers income, spending and savings',
    overview.includes('Monthly summary') &&
      overview.includes('Income') &&
      overview.includes('Spending') &&
      overview.includes('Savings') &&
      /vs usual/.test(overview),
  );
  check('monthly summary mentions purchase counts', /\d+ purchases? vs [\d.]+ usual/.test(overview));
  check('suggested next steps render', overview.includes('Suggested next steps') && /(Suggested|Positive|Steady)/.test(overview));
  check('savings waterfall renders with readout and legend', overview.includes('Savings waterfall') && overview.includes('Savings total') && overview.includes('Adds to savings') && overview.includes('Reduces savings'));
  check('waterfall exposes spoken bar labels', await page.evaluate(() => Array.from(document.querySelectorAll('[aria-label]')).some((node) => (node.getAttribute('aria-label') || '').startsWith('Usual savings, '))));
  check('waterfall data list lists factors', overview.includes('Usual savings ₹') && overview.includes('This cycle savings ₹'));
  check(
    'spending buckets render all four buckets',
    overview.includes('Where spending changed') &&
      overview.includes('Recurring bills & EMIs') &&
      overview.includes('Large one-offs') &&
      overview.includes('Discretionary spending') &&
      overview.includes('Everyday essentials'),
  );
  check('buckets explain classification rules', overview.includes('Large one-offs are non-recurring purchases of ₹5,000 or more'));
  check('frequency drivers render', overview.includes('More purchases than usual') && overview.includes('more purchases'));
  check('top merchant changes render', overview.includes('Top merchant changes') && overview.includes('vs usual'));
  check('caveat explains deterministic description', overview.includes('deterministic explanation of your own ledger totals'));
  await shot('autopsy-overview.png');

  /* 2 — expand factor card + transaction drill-down */
  check('factor card is expandable', await clickLabelPrefix('Income,'));
  const expanded = await text();
  check('expanded card explains the factor', /Income was ₹[\d,.]+ (higher|lower) than usual across \d+ deposits?/.test(expanded));
  check('expanded card lists largest transactions', expanded.includes('Largest transactions this cycle') && expanded.includes('Kotak Salary Credit'));
  await shot('autopsy-factor-expanded.png');
  check('transaction row opens transaction detail', await clickText('Kotak Salary Credit', { last: true }));
  let transactionUrl = '';
  for (let attempt = 0; attempt < 60; attempt++) {
    if (url().includes('/transaction/')) {
      transactionUrl = url();
      break;
    }
    await sleep(250);
  }
  check('transaction detail route opened', transactionUrl.includes('/transaction/'), transactionUrl);
  await sleep(1200);
  check('transaction detail renders the merchant', (await text()).includes('Kotak Salary Credit'));

  /* 3 — baseline mode toggle */
  check('autopsy reopens', await go('/autopsy', 'Contributing factors'));
  check('previous month toggle clickable', await clickText('Previous month'));
  await sleep(1400);
  const previousText = await text();
  check('baseline switches to a single previous month', /compared with [A-Z][a-z]+ \d{4}\./.test(previousText) && !previousText.includes('August 2026, September 2026, October 2026'));
  check('factors still render after toggle', previousText.includes('Contributing factors'));

  /* 4 — month picker */
  check('month picker opens', await clickLabelPrefix('Change month'));
  check('month picker sheet renders', await waitText('View month', 8000));
  await sleep(500);
  check('month picker lists cycles', (await text()).includes('October 2026'));
  await shot('autopsy-month-picker.png');
  check('selecting October 2026 works', await clickText('October 2026', { last: true }));
  await sleep(1600);
  const octoberText = await text();
  check('autopsy updates to the selected month', octoberText.includes('October 2026 (') || octoberText.includes('· October 2026 ('));

  /* 5 — merchant drill-down */
  check('autopsy opens for merchant link', await go('/autopsy', 'Top merchant changes'));
  const merchantClicked = await clickText('Amazon', { last: true });
  let merchantUrl = '';
  if (merchantClicked) {
    for (let attempt = 0; attempt < 60; attempt++) {
      if (url().includes('/merchant/')) {
        merchantUrl = url();
        break;
      }
      await sleep(250);
    }
  }
  check('top merchant opens merchant detail', merchantUrl.includes('/merchant/Amazon'), merchantUrl);

  /* 6 — Privacy Mode */
  check('home opens for privacy', await go('/', 'Safe to spend'));
  check('privacy on', await clickLabel('Hide amounts'));
  check('autopsy opens with privacy on', await go('/autopsy', 'Contributing factors'));
  await sleep(700);
  const masked = await text();
  check('autopsy masks all amounts and percentages', masked.includes('••••') && !masked.includes('₹') && !masked.includes('%'));
  check('waterfall is masked in privacy', masked.includes('Amounts hidden'));
  check('privacy keeps structural explanations', masked.includes('Savings change vs usual') && masked.includes('Where spending changed') && masked.includes('Contributing factors'));
  check('factor card expands with masked copy', await clickLabelPrefix('Income,'));
  check('expanded masked explanation still reads', /Income was •••• (higher|lower) than usual/.test(await text()));
  await shot('autopsy-privacy.png');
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
console.log('Financial autopsy verified');
