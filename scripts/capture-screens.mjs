// Captures a screenshot of every static route into ./screenshots.
//
//   node scripts/capture-screens.mjs [baseUrl] [width] [height]
//
// Uses the installed Chrome via puppeteer-core, waits for real content on each
// route (the SPA fallback serves index.html for every path), and reports the
// console errors it saw so a broken screen is never silently saved. Detail
// routes with dynamic ids are exercised by the verify-* scripts instead.
import { mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const [baseUrl = 'http://localhost:8081', width = '500', height = '900'] = process.argv.slice(2);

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

const SCREENS = [
  { name: '01-home', path: '/', waitFor: 'Safe to spend' },
  { name: '02-transactions', path: '/transactions', waitFor: 'Transactions' },
  { name: '03-transaction-new', path: '/transaction/new', waitFor: 'New transaction' },
  { name: '04-analytics', path: '/analytics', waitFor: 'Insights' },
  { name: '05-accounts', path: '/accounts', waitFor: 'Accounts' },
  { name: '06-budgets', path: '/budgets', waitFor: 'Budgets' },
  { name: '07-goals', path: '/goals', waitFor: 'Goals' },
  { name: '08-debts', path: '/debts', waitFor: 'Money owed' },
  { name: '09-recurring', path: '/recurring', waitFor: 'Recurring' },
  { name: '10-calendar', path: '/calendar', waitFor: 'Calendar' },
  { name: '11-reports', path: '/reports', waitFor: 'Reports' },
  { name: '12-cashflow', path: '/reports/cashflow', waitFor: 'Cash flow' },
  { name: '13-health', path: '/reports/health', waitFor: 'Financial health' },
  { name: '14-review', path: '/review', waitFor: 'Review' },
  { name: '15-settings', path: '/settings', waitFor: 'Settings' },
  { name: '16-appearance', path: '/settings/appearance', waitFor: 'Appearance' },
  { name: '17-dashboard-editor', path: '/settings/dashboard', waitFor: 'Dashboard' },
  { name: '18-rules', path: '/rules', waitFor: 'Rules' },
  { name: '19-templates', path: '/templates', waitFor: 'Templates' },
  { name: '20-import-export', path: '/data', waitFor: 'Import' },
  { name: '21-installments', path: '/installments', waitFor: 'Installments' },
  { name: '22-investments', path: '/investments', waitFor: 'Investments' },
  { name: '23-shopping', path: '/shopping', waitFor: 'Shopping' },
  { name: '24-shared', path: '/shared', waitFor: 'Shared expenses' },
  { name: '25-shared-new', path: '/shared/expense/new', waitFor: 'New shared expense' },
  { name: '26-inbox', path: '/inbox', waitFor: 'Inbox' },
  { name: '27-merchants', path: '/merchants', waitFor: 'Merchants' },
  { name: '28-categories', path: '/categories', waitFor: 'Categories' },
  { name: '29-tags', path: '/tags', waitFor: 'Tags' },
  { name: '30-ai', path: '/ai', waitFor: 'Financial intelligence' },
  { name: '31-quick-entry', path: '/quick-entry', waitFor: 'Quick entry' },
  { name: '32-category-trends', path: '/category-trends', waitFor: 'Category trends' },
  { name: '33-account-groups', path: '/account-groups', waitFor: 'Account groups' },
  { name: '34-adjust', path: '/adjust', waitFor: 'Reconcile' },
  { name: '35-debt-new', path: '/debt/new', waitFor: 'New debt' },
  { name: '36-monthly-review', path: '/reports/monthly', waitFor: 'Monthly review' },
  { name: '37-balance-report', path: '/reports/balance', waitFor: 'Balance report' },
  { name: '38-outlook', path: '/reports/outlook', waitFor: 'Outlook' },
  { name: '39-spending-report', path: '/reports/spending', waitFor: 'Spending report' },
  { name: '40-credit-report', path: '/reports/credit', waitFor: 'Credit report' },
  { name: '41-assets-report', path: '/reports/assets', waitFor: 'Assets report' },
  { name: '42-settings-charts', path: '/settings/charts', waitFor: 'Charts' },
  { name: '43-settings-finance', path: '/settings/finance', waitFor: 'Finance' },
  { name: '44-settings-transactions', path: '/settings/transactions', waitFor: 'Transactions' },
  { name: '45-settings-notifications', path: '/settings/notifications', waitFor: 'Notifications' },
  { name: '46-settings-security', path: '/settings/security', waitFor: 'Security' },
  { name: '47-settings-ai', path: '/settings/ai', waitFor: 'AI' },
  { name: '48-settings-widgets', path: '/settings/widgets', waitFor: 'Widgets' },
  { name: '49-settings-about', path: '/settings/about', waitFor: 'About' },
  { name: '50-onboarding', path: '/onboarding', waitFor: 'Set up Wallnut' },
];

const browser = await puppeteer.launch({
  executablePath,
  headless: true,
  args: [`--window-size=${width},${height}`, '--disable-gpu', '--no-first-run'],
  // Chrome 154+ rejects setDeviceMetricsOverride from older CDP clients.
  defaultViewport: null,
});

const page = await browser.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text());
});

// Warm up: first load seeds the demo database, so every route after that is fast.
await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 60_000 });
for (let attempt = 0; attempt < 60; attempt++) {
  const body = await page.evaluate(() => document.body.innerText || '');
  if (body.includes('Safe to spend') || body.includes('Net worth') || /couldn't start/i.test(body)) break;
  await new Promise((resolve) => setTimeout(resolve, 1000));
}

let captured = 0;
let missing = 0;
for (const screen of SCREENS) {
  try {
    await page.goto(`${baseUrl}${screen.path}`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    const started = Date.now();
    let ready = false;
    while (Date.now() - started < 20_000) {
      const body = await page.evaluate(() => document.body.innerText || '');
      if (body.includes(screen.waitFor) && body.length > 40) {
        ready = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
    // Let async queries and reveal animations settle before capturing.
    await new Promise((resolve) => setTimeout(resolve, 1600));
    const finalBody = await page.evaluate(() => document.body.innerText || '');
    if (/Unmatched Route|This screen doesn't exist|This screen doesn’t exist|couldn't start/i.test(finalBody)) {
      console.log(`✗ ${screen.name}: error or unmatched route rendered`);
      missing++;
      continue;
    }
    await page.screenshot({ path: join(root, 'screenshots', `${screen.name}.png`) });
    captured++;
    if (!ready) missing++;
    console.log(`${ready ? '✓' : '·'} ${screen.name}${ready ? '' : ` (content marker "${screen.waitFor}" not found)`}`);
  } catch (error) {
    missing++;
    console.log(`✗ ${screen.name}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

await browser.close();
console.log(`\n${captured}/${SCREENS.length} screenshots written to screenshots/ (${missing} with missing markers)`);
if (errors.length > 0) {
  console.log('\nCONSOLE ERRORS (deduplicated):');
  for (const line of Array.from(new Set(errors)).slice(0, 10)) console.log(`  ${line.slice(0, 200)}`);
}
