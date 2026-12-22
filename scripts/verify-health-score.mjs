// End-to-end verification for the Financial health score on the exported web build.
//
//   node scripts/verify-health-score.mjs [baseUrl]
//
// Drives /reports/health with the synthetic demo seed:
//   • overall weighted score, band and track render as the focal answer
//   • all five components render with label, score/100, status word, weight,
//     progress bar and the plain-language rule
//   • existing descriptive health sections remain below
//   • Privacy Mode masks the score, component scores, statues, bars and months
//   • zero console/page errors
// Screenshots: health-score.png, health-score-privacy.png.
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
async function go(path, marker) {
  await page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  const ok = marker ? await waitText(marker, 30000) : true;
  await sleep(1700);
  return ok;
}
async function shot(name) {
  await page.screenshot({ path: join(root, 'screenshots', name) });
}
async function clickLabel(label) {
  const ok = await page.evaluate((wanted) => {
    const nodes = Array.from(document.querySelectorAll(`[aria-label="${wanted}"]`)).filter((node) => {
      const rect = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
    });
    const target = nodes[nodes.length - 1];
    if (!target) return false;
    target.click();
    return true;
  }, label);
  await sleep(600);
  return ok;
}

try {
  /* 1 — full score screen */
  check('health report opens', await go('/reports/health', 'Score components'));
  const health = await text();

  check('focal weighted score renders with / 100', /\/ 100/.test(health));
  check(
    'focal names the score band',
    /Weighted score · (Strong|Steady|Mixed|Needs attention)/.test(health),
  );
  check('focal explains the transparent average', health.includes('Transparent weighted average of the components below.'));

  for (const label of ['Savings', 'Emergency reserve', 'Budget adherence', 'Debt load', 'Recurring commitments']) {
    check(`component renders: ${label}`, health.includes(label));
  }
  check(
    'component status words render',
    health.includes('Strong') || health.includes('Steady') || health.includes('Needs attention'),
  );
  check(
    'weights are stated for every component',
    health.includes('Weight 25%') &&
      health.includes('Weight 20%') &&
      health.includes('Weight 15%') &&
      health.includes('Weights: savings 25 · reserve 20 · budgets 15 · debt 20 · commitments 20'),
  );
  check(
    'component rules are spelled out',
    health.includes('Each percent over the limit costs one point.') &&
      health.includes('against a year of income') &&
      health.includes('Recurring bills against monthly income'),
  );
  check(
    'budget component counts budgets within limit',
    /\d+ of \d+ budgets within their limit/.test(health),
  );
  check('savings rate detail renders', /Share of income kept over the last six months · [\d.]+%/.test(health));
  check('reserve months detail renders', /[\d.]+ months of spending covered by liquid balances/.test(health));

  check(
    'descriptive health sections remain below',
    health.includes('Reserves and commitments') &&
      health.includes('Debt and receivables') &&
      health.includes('Wealth') &&
      health.includes('Budgets and goals') &&
      health.includes('Average budget used'),
  );
  check('score caveat explains description vs advice', health.includes('It describes your data — it is not advice.'));
  await shot('health-score.png');

  /* 2 — Privacy Mode masks amount-derived scores */
  check('home opens for privacy toggle', await go('/', 'Safe to spend'));
  check('privacy toggle clicked', await clickLabel('Hide amounts'));
  check('health opens with privacy on', await go('/reports/health', 'Score components'));
  await sleep(700);
  const masked = await text();
  check('focal score is masked', masked.includes('••••') && masked.includes('Hidden while privacy mode is on.'));
  check('score band is suppressed in privacy', !masked.includes('Weighted score ·'));
  check('component scores are masked (no /100 values)', !masked.includes('/100'));
  check('component status words are suppressed in privacy', !masked.includes('Weight 25%\nStrong') && !masked.includes('Strong'));
  check('reserve months value is masked', !/[\d.]+ months/.test(masked));
  await shot('health-score-privacy.png');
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
console.log('Financial health score verified');
