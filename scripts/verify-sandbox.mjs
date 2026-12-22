// End-to-end verification for the Financial Sandbox on the exported web build.
//
//   node scripts/verify-sandbox.mjs [baseUrl]
//
// Drives the synthetic demo seed:
//   • /sandbox shows the baseline summary and empty state
//   • 2-step wizard: name → add "New loan or EMI" ₹5,000 for 12 months via the
//     event editor sheet → preview at 12 months → save
//   • scenario detail: focal monthly savings, comparison rows, chart legend,
//     event timeline; switching to 24 months shows the projected cash shortfall
//   • creating a second scenario enables side-by-side comparison on /sandbox
//   • editing a scenario renames it and persists
//   • deleting a scenario asks for confirmation and removes it
//   • Privacy Mode masks amounts and the chart
//   • zero console/page errors
// Screenshots: sandbox-home-empty.png, sandbox-wizard-build.png,
// sandbox-wizard-preview.png, sandbox-detail-12.png, sandbox-detail-24.png,
// sandbox-home-compare.png, sandbox-detail-privacy.png.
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
async function clickButton(value, { last = true } = {}) {
  const ok = await page.evaluate(
    (needle, preferLast) => {
      const nodes = Array.from(document.querySelectorAll('button, [role="button"]')).filter((node) => {
        if ((node.textContent || '').trim() !== needle) return false;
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
    value,
    last,
  );
  await sleep(650);
  return ok;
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
async function buttonDisabled(value) {
  return page.evaluate((needle) => {
    const nodes = Array.from(document.querySelectorAll('button, [role="button"]')).filter((node) => {
      if ((node.textContent || '').trim() !== needle) return false;
      const rect = node.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
    const target = nodes[nodes.length - 1];
    if (!target) return null;
    return target.disabled === true || target.getAttribute('aria-disabled') === 'true';
  }, value);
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
  await sleep(400);
  return ok;
}
async function inputValueByLabel(label) {
  return page.evaluate((targetLabel) => {
    const inputs = Array.from(document.querySelectorAll('input, textarea')).filter((node) => {
      if ((node.getAttribute('aria-label') || '') !== targetLabel) return false;
      const rect = node.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
    const input = inputs[inputs.length - 1];
    return input ? input.value : null;
  }, label);
}

async function addEvent(typeLabel, amountLabel, amountValue) {
  const opened = await clickButton('Add event', { last: true });
  if (!opened) return false;
  if (!(await waitText('Add hypothetical event', 10000))) return false;
  await sleep(400);
  const picked = await clickButton(typeLabel, { last: true });
  if (!picked) return false;
  await sleep(450);
  if (amountLabel) {
    const typed = await setInputByLabel(amountLabel, amountValue);
    if (!typed) return false;
  }
  const added = await clickButton('Add event', { last: true });
  if (!added) return false;
  return waitGone('Add hypothetical event', 12000);
}

try {
  /* 1 — sandbox home with baseline and empty state */
  await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 90000 });
  check('app boots', await waitText('Net worth', 45000));
  await sleep(1800);
  check('sandbox opens', await go('/sandbox', 'Starting position'));
  const homeText = await text();
  check('baseline focal shows monthly savings', homeText.includes('Monthly savings') && homeText.includes('Current path'));
  check(
    'starting position rows render',
    homeText.includes('Available cash') &&
      homeText.includes('Net worth') &&
      homeText.includes('Monthly income') &&
      homeText.includes('Fixed expenses & EMIs') &&
      homeText.includes('Subscription portion') &&
      homeText.includes('Budget-based spending') &&
      homeText.includes('Planned goal savings') &&
      homeText.includes('Investment contributions'),
  );
  check('baseline explains double-count protection', homeText.includes('nothing is counted twice'));
  check('empty scenarios state renders', homeText.includes('No scenarios yet'));
  await shot('sandbox-home-empty.png');

  /* 2 — wizard: create "New laptop on EMI" with a ₹5,000 EMI for 12 months */
  check('new scenario opens', await clickButton('New scenario', { last: true }));
  check('wizard build step renders', await waitText('Hypothetical events', 15000));
  await sleep(500);
  check('step indicator says step 1 of 2', (await text()).includes('Step 1 of 2'));
  check('preview is disabled until name + event exist', (await buttonDisabled('Preview projection')) === true);
  check('scenario name accepts input', await setInputByLabel('Scenario name', 'New laptop on EMI'));
  check('event editor opens', await clickButton('Add event', { last: true }));
  check('editor sheet renders', await waitText('Add hypothetical event', 10000));
  await sleep(500);
  const editorText = await text();
  check(
    'event types cover the brief',
    ['Salary change', 'Job loss', 'Additional income', 'New loan or EMI', 'Major purchase', 'Move to another city', 'Living expense change', 'Cancel subscriptions', 'Investment contribution'].every(
      (label) => editorText.includes(label),
    ),
  );
  await clickButton('New loan or EMI', { last: true });
  await sleep(500);
  const emiText = await text();
  check('EMI event shows amount field and fixed period default', emiText.includes('Monthly EMI') && emiText.includes('12'));
  check('EMI amount accepts input', await setInputByLabel('Monthly EMI', '5000'));
  check('EMI event added', await clickButton('Add event', { last: true }) && (await waitGone('Add hypothetical event', 12000)));
  await sleep(500);
  const buildText = await text();
  check('event row summarises EMI + schedule', buildText.includes('New loan or EMI') && buildText.includes('−₹5,000/month EMI') && buildText.includes('From now · for 12 months'));
  check('preview is enabled now', (await buttonDisabled('Preview projection')) === false);
  await shot('sandbox-wizard-build.png');

  /* 3 — preview and save */
  check('preview action works', await clickButton('Preview projection', { last: true }));
  check('preview step renders', await waitText('Against your current path (12 months)', 15000));
  await sleep(600);
  const previewText = await text();
  check('preview shows step 2 of 2', previewText.includes('Step 2 of 2'));
  check('preview shows focal monthly savings', previewText.includes('With this scenario · first month'));
  check(
    'preview comparison rows render',
    previewText.includes('Monthly savings') &&
      previewText.includes('Savings after 12 months') &&
      previewText.includes('Projected cash') &&
      previewText.includes('Projected net worth') &&
      previewText.includes('Monthly EMI'),
  );
  check('preview cites current path values', previewText.includes('Current path'));
  check('preview lists scenario event', previewText.includes('Events in this scenario') && previewText.includes('New loan or EMI'));
  await shot('sandbox-wizard-preview.png');
  check('save scenario is clickable', await clickButton('Save scenario', { last: true }));
  check('detail page opens after save', await waitText('Projection horizon', 15000));
  await sleep(1200);
  const detailText = await text();
  check('detail title shows scenario name', detailText.includes('New laptop on EMI'));
  check(
    'horizon chips render 3/6/12/24/60',
    ['3 months', '6 months', '12 months', '24 months', '60 months'].every((label) => detailText.includes(label)),
  );
  check('detail comparison renders at 12 months', detailText.includes('Against your current path (12 months)'));
  check('detail chart legend renders both series', detailText.includes('With scenario') && detailText.includes('Current path'));
  check('detail event timeline renders', detailText.includes('Hypothetical events') && detailText.includes('New loan or EMI'));
  check('detail shows monthly EMI row', detailText.includes('Monthly EMI') && detailText.includes('₹5,000'));
  await shot('sandbox-detail-12.png');

  /* 4 — switch horizon to 24 months: cash shortfall warning appears */
  check('24 month chip clickable', await clickButton('24 months', { last: true }));
  check('comparison switches to 24 months', await waitText('Against your current path (24 months)', 12000));
  await sleep(800);
  const detail24 = await text();
  check('24-month savings row updates', detail24.includes('Savings after 24 months'));
  check(
    'risk warning appears when projected cash goes negative',
    detail24.includes('Projected cash falls below zero') || detail24.includes('Projected cash dips below your reserve'),
  );
  check('warning copy avoids run out language', !detail24.toLowerCase().includes('run out'));
  await shot('sandbox-detail-24.png');

  /* 5 — second scenario for side-by-side comparison */
  check('sandbox home reopens', await go('/sandbox', 'Saved scenarios'));
  check('saved scenario row appears', (await text()).includes('New laptop on EMI') && (await text()).includes('12-month savings'));
  check('compare section is hidden with one scenario', !(await text()).includes('Compare scenarios'));
  check('new scenario opens from home', await clickButton('New scenario', { last: true }));
  check('second wizard opens', await waitText('Hypothetical events', 12000));
  await sleep(600);
  check('second scenario name accepts input', await setInputByLabel('Scenario name', 'Cancel subscriptions'));
  check('subscription event added', await addEvent('Cancel subscriptions', 'Monthly saving', '1000'));
  await sleep(500);
  check('subscription event row renders', (await text()).includes('Cancel subscriptions') && (await text()).includes('+₹1,000/month saved'));
  check('second preview opens', await clickButton('Preview projection', { last: true }));
  check('second preview renders', await waitText('Against your current path (12 months)', 15000));
  check('second save works', await clickButton('Save scenario', { last: true }));
  check('second detail opens', await waitText('Projection horizon', 15000));
  await sleep(800);
  check('second scenario title renders', (await text()).includes('Cancel subscriptions'));

  check('sandbox home reopens for compare', await go('/sandbox', 'Compare scenarios (12 months)'));
  const compareText = await text();
  check('compare section shows Scenario A and Scenario B', compareText.includes('Scenario A') && compareText.includes('Scenario B'));
  check('compare rows show both series', compareText.includes('Primary value is Scenario A'));
  await shot('sandbox-home-compare.png');

  /* 6 — edit existing scenario: rename persists */
  check('scenario opens for edit from list', await clickText('New laptop on EMI', { last: false }));
  check('scenario detail opens', await waitText('Projection horizon', 15000));
  await sleep(700);
  check('edit scenario button opens wizard', await clickButton('Edit scenario', { last: true }));
  check('wizard edit step loads', await waitText('Step 1 of 2', 12000));
  await sleep(700);
  check('edit prefills scenario name', (await inputValueByLabel('Scenario name')) === 'New laptop on EMI');
  check('edit prefills event row', (await text()).includes('New loan or EMI') && (await text()).includes('−₹5,000/month EMI'));
  check('rename input works', await setInputByLabel('Scenario name', 'Laptop on EMI'));
  check('edit preview opens', await clickButton('Preview projection', { last: true }));
  check('edit preview renders', await waitText('Against your current path (12 months)', 15000));
  check('save changes works', await clickButton('Save changes', { last: true }));
  check('renamed detail opens', await waitText('Projection horizon', 15000));
  await sleep(900);
  check('renamed scenario persists', (await text()).includes('Laptop on EMI'));

  /* 7 — delete second scenario with confirmation */
  check('sandbox home reopens for delete', await go('/sandbox', 'Saved scenarios'));
  check('second scenario opens', await clickText('Cancel subscriptions', { last: false }));
  check('second detail opens for delete', await waitText('Projection horizon', 15000));
  await sleep(700);
  check('delete button opens confirmation', await clickButton('Delete scenario', { last: true }));
  check('confirmation names the scenario', await waitText('Delete Cancel subscriptions?', 10000));
  check('confirmation explains ledger safety', (await text()).includes('never changed by the sandbox'));
  check('confirm delete clickable', await clickButton('Delete scenario', { last: true }));
  check('returns to sandbox home', await waitText('Starting position', 15000));
  await sleep(1000);
  const afterDelete = await text();
  check('deleted scenario is gone', !afterDelete.includes('Cancel subscriptions'));
  check('remaining scenario still listed', afterDelete.includes('Laptop on EMI'));

  /* 8 — Privacy Mode masks the sandbox */
  check('home opens for privacy', await go('/', 'Safe to spend'));
  check('privacy on', await clickLabel('Hide amounts'));
  check('sandbox opens with privacy on', await go('/sandbox', 'Starting position'));
  await sleep(700);
  const privateHome = await text();
  check('sandbox baseline amounts are masked', privateHome.includes('••••') && !privateHome.includes('₹'));
  check('scenario opens with privacy on', await clickText('Laptop on EMI', { last: false }));
  check('private detail opens', await waitText('Projection horizon', 15000));
  await sleep(700);
  const privateDetail = await text();
  check('detail amounts are masked', privateDetail.includes('••••') && !privateDetail.includes('₹'));
  check('chart is masked in privacy', privateDetail.includes('Amounts hidden'));
  await shot('sandbox-detail-privacy.png');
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
console.log('Financial Sandbox verified');
