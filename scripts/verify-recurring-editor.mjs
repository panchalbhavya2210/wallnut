// End-to-end verification for the Recurring editor fields on the web build.
//
//   node scripts/verify-recurring-editor.mjs [baseUrl]
//
// Drives the seeded Netflix schedule:
//   • opening a schedule shows Notes, End date and Reminder (0/1/3/7 days) fields
//   • choosing an End date before the next occurrence blocks Save with an inline error
//   • removing the end date, entering a note and choosing "7 days before", then Save persists:
//     reopening shows the note, the selected reminder chip and the note on the row
//   • zero console/page errors
// Screenshots: recurring-editor-fields.png, recurring-editor-error.png.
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
async function waitGone(needle, timeout = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (!(await text()).includes(needle)) return true;
    await sleep(250);
  }
  return false;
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
async function chipSelected(label) {
  return page.evaluate((value) => {
    const buttons = Array.from(document.querySelectorAll('button[role="button"]')).filter((node) => {
      if ((node.getAttribute('aria-label') || '') !== value) return false;
      const rect = node.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
    return buttons.some((button) => {
      const inner = button.firstElementChild;
      if (!inner) return false;
      const background = getComputedStyle(inner).backgroundColor;
      return background !== 'rgba(0, 0, 0, 0)' && background !== 'transparent';
    });
  }, label);
}

try {
  await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 90000 });
  check('app boots', await waitText('Net worth', 45000));
  await sleep(1800);

  await page.goto(`${base}/recurring`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  check('recurring opens', await waitText('Recurring', 30000));
  await sleep(1900);

  // The first visible Netflix text is the schedule row (Subscriptions card is later).
  check('seeded Netflix schedule opens its editor', await clickText('Netflix', { last: false }));
  check('editor opens', await waitText('Edit recurring payment', 10000));
  await sleep(500);
  const editorText = await text();
  check('Notes field renders', editorText.includes('Notes'));
  check('End date field renders', editorText.includes('End date') && editorText.includes('No end date'));
  check(
    'Reminder chips render',
    editorText.includes('Reminder') &&
      editorText.includes('On the day') &&
      editorText.includes('1 day before') &&
      editorText.includes('3 days before') &&
      editorText.includes('7 days before'),
  );
  await shot('recurring-editor-fields.png');

  // End date before the next occurrence is rejected inline.
  check('end date picker opens', await clickText('No end date'));
  check('end date sheet renders', await waitText('Yesterday', 8000));
  await sleep(500);
  check('quick Yesterday chip is clickable', await clickText('Yesterday'));
  await sleep(500);
  await shot('recurring-editor-fields.png');
  check('Save blocks an end date before the next occurrence', await clickText('Save'));
  check('inline validation error appears', await waitText('End date must be on or after the next occurrence.', 8000));
  await shot('recurring-editor-error.png');

  // Remove end date, add a note, pick 7 days before and save.
  check('remove end date is clickable', await clickText('Remove end date'));
  await sleep(400);
  check('end date resets to none', (await text()).includes('No end date'));
  check('note can be typed', await setInputByLabel('Notes', 'Shared family plan'));
  check('reminder chip can be selected', await clickText('7 days before'));
  await sleep(300);
  check('7 days before chip is selected', await chipSelected('7 days before'));
  check('save is clickable after fixing', await clickText('Save'));
  check('editor closes after saving', await waitGone('Edit recurring payment', 15000));
  await sleep(1000);
  const afterSave = await text();
  check('row shows the saved note', afterSave.includes('Shared family plan'));
  check('row shows the 7-day reminder setting', afterSave.includes('7 days before'));

  // Reopen to confirm persistence from the database.
  check('reopening Netflix works', await clickText('Netflix', { last: false }));
  check('editor reopens', await waitText('Edit recurring payment', 10000));
  await sleep(700);
  check('saved note persisted', (await inputValueByLabel('Notes')) === 'Shared family plan');
  check('saved reminder chip persisted', await chipSelected('7 days before'));
  check('end date persisted as none', (await text()).includes('No end date'));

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
console.log('Recurring editor fields verified');
