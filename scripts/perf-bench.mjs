// Headless synthetic performance benchmark driver (Perf Overhaul Phase 1).
//
//   node scripts/perf-bench.mjs [baseUrl= http://localhost:8081] [counts=1000,10000,50000,100000] [--iterations=7] [--out=.expo/perf-report.json]
//
// Runs in a fresh headless Chrome profile, seeds a synthetic benchmark account
// (never touching any user database), measures query timings with the dev-only
// instrumentation, and writes a JSON report. Web preview numbers are a proxy
// for device performance; physical Android targets remain Unverified until
// measured on a profiling build on device.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2);
const positional = args.filter((arg) => !arg.startsWith('--'));
const option = (name, fallback) => {
  const prefix = `--${name}=`;
  const found = args.find((arg) => arg.startsWith(prefix));
  return found ? found.slice(prefix.length) : fallback;
};
const base = (positional[0] ?? 'http://localhost:8081').replace(/\/$/, '');
const counts = (positional[1] ?? '1000,10000,50000,100000')
  .split(',')
  .map((value) => Number(value.trim()))
  .filter((value) => Number.isFinite(value) && value > 0);
const iterations = Number(option('iterations', '7'));
const outPath = option('out', join('.expo', 'perf-report.json'));
const chromeCandidates = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];
const executablePath = chromeCandidates.find((candidate) => existsSync(candidate));
if (!executablePath) {
  console.error('No Chrome/Edge found.');
  process.exit(1);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const browser = await puppeteer.launch({
  executablePath,
  headless: true,
  args: ['--window-size=900,1000', '--disable-gpu', '--no-first-run', '--disable-extensions'],
  defaultViewport: null,
});
const page = await browser.newPage();
const consoleErrors = [];
page.on('pageerror', (error) => consoleErrors.push(error.message));
page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text());
});

await page.goto(`${base}/settings/about?perf=1`, { waitUntil: 'domcontentloaded', timeout: 60000 });
let ready = false;
for (let attempt = 0; attempt < 160; attempt += 1) {
  ready = await page.evaluate(() => {
    const api = globalThis.__WALLNUT_PERF__;
    if (!api?.seedSynthetic || !api?.snapshot) return false;
    const startup = api.snapshot().startup ?? [];
    return startup.some((mark) => mark.name === 'boot:ui-ready');
  });
  if (ready) break;
  await sleep(500);
}
if (!ready) {
  console.error('Perf benchmark tools did not register (dev/web preview only).');
  await browser.close();
  process.exit(1);
}
const bootSnapshot = await page.evaluate(() => globalThis.__WALLNUT_PERF__.snapshot());
const bootStats = Object.fromEntries(bootSnapshot.stats.filter((stat) => stat.name.startsWith('startup.')).map((stat) => [stat.name, stat.lastMs]));
const results = [];
for (const count of counts) {
  const started = Date.now();
  const seeded = await page.evaluate(async (n) => globalThis.__WALLNUT_PERF__.seedSynthetic(n), count);
  await sleep(600);
  const report = await page.evaluate(async (it) => globalThis.__WALLNUT_PERF__.runBenchmark(it), iterations);
  results.push({ count, seedMs: seeded.durationMs, seedWallMs: Date.now() - started, report });
  console.log(`\n${count.toLocaleString()} synthetic transactions (seed ${seeded.durationMs} ms)`);
  for (const stat of report.stats) {
    console.log(`  ${stat.name.padEnd(30)} ${String(stat.ms).padStart(8)} ms  ${stat.rows !== undefined ? `(${stat.rows} rows)` : ''}`);
  }
}
await page.evaluate(() => globalThis.__WALLNUT_PERF__.clearSynthetic());
const finalSnapshot = await page.evaluate(() => globalThis.__WALLNUT_PERF__.snapshot());
const output = {
  generatedAt: new Date().toISOString(),
  base,
  iterations,
  bootStats,
  memory: finalSnapshot.memory,
  navigationTiming: bootSnapshot.navigationTiming,
  consoleErrors: consoleErrors.slice(0, 10),
  results,
};
const resolvedOut = outPath.startsWith('.') ? join(root, outPath) : outPath;
mkdirSync(dirname(resolvedOut), { recursive: true });
let merged = output;
if (option('merge', '') === 'true' && existsSync(resolvedOut)) {
  try {
    const previous = JSON.parse(readFileSync(resolvedOut, 'utf8'));
    merged = { ...output, results: [...(previous.results ?? []), ...results] };
  } catch {
    // ignore malformed previous report
  }
}
writeFileSync(resolvedOut, JSON.stringify(merged, null, 2));
console.log(`\nWrote ${resolvedOut}`);
if (consoleErrors.length > 0) console.log('console errors:', Array.from(new Set(consoleErrors)).slice(0, 5));
await browser.close();
process.exit(consoleErrors.length > 0 ? 1 : 0);
