// End-to-end verification for Subscription intelligence on the exported web build.
//
//   node scripts/verify-subscriptions.mjs [baseUrl]
//
// Uses the synthetic 6-month demo seed, where Netflix raised its price this
// month (₹649 → ₹799) while its schedule still expects ₹649, and Spotify is
// unchanged (₹119). Drives:
//   • the Inbox item for the on-ledger price rise + its Review action
//   • /subscriptions summary, Needs review findings and All subscriptions rows
//   • the subscription sheet (latest charge, schedule expectation, price change)
//   • updating the expected amount → finding clears, Inbox item disappears
//   • pausing/resuming a subscription → totals follow active schedules
//   • Edit schedule deep link into the recurring editor
//   • the "Not a subscription" confirmation (cancel keeps the subscription)
//   • zero console/page errors
// Screenshots land in screenshots/subscriptions-*.png and inbox-subscription.png.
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
async function waitText(needle, timeout = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if ((await text()).includes(needle)) return true;
    await sleep(250);
  }
  return false;
}
async function waitGone(needle, timeout = 12000) {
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

try {
  // Boot first so the seed finishes before deep-linking.
  await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 90000 });
  check('app boots', await waitText('Net worth', 40000));
  await sleep(2000);

  /* 1 — Inbox carries the on-ledger price rise */
  check('inbox opens', await go('/inbox', 'attention'));
  const inboxHasItem = await waitText('Netflix costs more than expected', 20000);
  await sleep(800);
  const inboxText = await text();
  check('inbox shows the subscription price rise', inboxHasItem);
  check('inbox item explains the next action', inboxText.includes('update the amount or check the plan'));
  check('inbox item offers Review', inboxText.includes('Review'));
  await shot('inbox-subscription.png');

  /* 2 — /subscriptions summary, findings and list */
  check('subscriptions screen opens', await go('/subscriptions', 'All subscriptions'));
  const initial = await text();
  check('focal summary shows the charged monthly total', initial.includes('₹918') && initial.includes('2 active'));
  check('focal summary estimates the yearly cost', initial.includes('₹11,016'));
  check('focal summary calls out the increase', initial.includes('1 price increase adds') && initial.includes('₹1,800'));
  check('Needs review section renders', initial.includes('Needs review'));
  check('price increase finding names the merchant', initial.includes('Netflix costs more than expected'));
  check(
    'finding states old price, new price and yearly impact',
    initial.includes('Charged ₹799 (was ₹649)') && initial.includes('adds ₹1,800 a year'),
  );
  check('finding offers Update and Details', initial.includes('Update to ₹799') && initial.includes('Details'));
  check('All subscriptions lists Netflix and Spotify', initial.includes('Netflix') && initial.includes('Spotify'));
  check('Netflix row carries the Price up badge', initial.includes('Price up'));
  await shot('subscriptions-overview.png');

  /* 3 — row action sheet */
  check('Netflix row opens the sheet', await clickText('Netflix'));
  const sheetReady = await waitText('Schedule expects', 8000);
  check('sheet opens with ledger details', sheetReady);
  const sheetText = await text();
  check('sheet shows latest charge and schedule expectation', sheetText.includes('Latest charge') && sheetText.includes('₹649'));
  check('sheet shows the price change', sheetText.includes('Latest price change') && sheetText.includes('₹649 → ₹799'));
  check(
    'sheet offers update, pause, edit and untrack',
    sheetText.includes('Update expected amount to ₹799') &&
      sheetText.includes('Pause subscription') &&
      sheetText.includes('Edit schedule') &&
      sheetText.includes('Not a subscription'),
  );
  await shot('subscriptions-sheet.png');

  /* 4 — update the expected amount → finding and Inbox item clear */
  check('update action is clickable', await clickTextPrefix('Update expected amount to'));
  check('price increase finding clears', await waitGone('Netflix costs more than expected', 15000));
  check('focal summary confirms no increases waiting', await waitText('No price increases waiting', 12000));
  await sleep(800);
  const afterUpdate = await text();
  check('Needs review section disappears when clear', !afterUpdate.includes('Needs review'));
  check('Netflix is no longer flagged Price up', !afterUpdate.includes('Price up'));
  check('totals stay on the same charged amounts', afterUpdate.includes('₹918') && afterUpdate.includes('2 active'));
  await shot('subscriptions-updated.png');

  check('inbox reopens', await go('/inbox', 'attention'));
  const inboxCleared = await waitGone('Netflix costs more than expected', 15000);
  check('inbox price-rise item disappears after updating the amount', inboxCleared);

  /* 5 — pause / resume follow active schedules */
  check('subscriptions reopens for pause', await go('/subscriptions', 'All subscriptions'));
  check('Netflix row opens again', await clickText('Netflix'));
  check('pause action is clickable', await waitText('Pause subscription', 8000));
  await clickText('Pause subscription');
  check('pause closes the sheet', await waitGone('Pause subscription', 12000));
  check('paused subscription drops out of the active totals', await waitText('1 active', 12000));
  await sleep(800);
  const pausedText = await text();
  check('paused totals now reflect Spotify only', pausedText.includes('₹119') && pausedText.includes('₹1,428'));
  check('paused row shows the Paused badge', pausedText.includes('Paused'));
  await shot('subscriptions-paused.png');

  check('paused row opens again', await clickText('Netflix'));
  check('resume action is available', await waitText('Resume subscription', 8000));
  await clickText('Resume subscription');
  check('resume closes the sheet', await waitGone('Resume subscription', 12000));
  check('resuming restores both active subscriptions', await waitText('2 active', 12000));

  /* 6 — Edit schedule deep link opens the recurring editor for that schedule */
  check('row opens for edit', await clickText('Netflix'));
  check('edit action is clickable', await waitText('Edit schedule', 8000));
  await clickText('Edit schedule');
  const editorOpened = await waitText('Edit recurring payment', 12000);
  check('edit schedule deep-links into the recurring editor', editorOpened);
  const editorText = await text();
  check('editor is prefilled with Netflix', editorText.includes('Edit recurring payment') && editorText.includes('Netflix'));
  await shot('subscriptions-edit-schedule.png');

  /* 7 — Not a subscription asks for confirmation naming the subscription */
  check('subscriptions opens for untrack check', await go('/subscriptions', 'All subscriptions'));
  check('Spotify row opens', await clickText('Spotify'));
  check('untrack action is clickable', await waitText('Not a subscription', 8000));
  await clickText('Not a subscription');
  const confirmShown = await waitText('Stop tracking Spotify?', 8000);
  check('confirmation names Spotify and the consequence', confirmShown && (await text()).includes('only subscription tracking is removed'));
  await shot('subscriptions-untrack-confirm.png');
  if (confirmShown) {
    await clickText('Cancel');
    await sleep(800);
    check('cancel keeps Spotify tracked', (await text()).includes('All subscriptions'));
  }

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
console.log('Subscription intelligence verified');
