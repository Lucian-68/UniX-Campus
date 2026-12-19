import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchEdgeBrowser, startVitePreview } from './helpers.mjs';
import { startSelfCheckServer } from './self-check.mjs';
import { buildTier1Tests } from './tier1.mjs';
import { buildTier2Tests } from './tier2.mjs';
import { buildTier3Tests } from './tier3.mjs';
import { buildTier4Tests } from './tier4.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');

function parseArgs(argv) {
  const opts = {
    tier: 'all',
    baseUrl: '',
    screenshotsDir: path.join(os.tmpdir(), 'aura_e2e_shots'),
    selfCheck: false,
    headed: false,
    filter: '',
  };
  for (const arg of argv) {
    if (arg.startsWith('--tier=')) opts.tier = arg.slice('--tier='.length).trim();
    else if (arg.startsWith('--base-url=')) opts.baseUrl = arg.slice('--base-url='.length).trim();
    else if (arg.startsWith('--screenshots-dir=')) opts.screenshotsDir = arg.slice('--screenshots-dir='.length).trim();
    else if (arg === '--self-check') opts.selfCheck = true;
    else if (arg === '--headed') opts.headed = true;
    else if (arg.startsWith('--filter=')) opts.filter = arg.slice('--filter='.length).trim();
  }
  return opts;
}

function collectSuites(tier) {
  const map = {
    '1': () => [{ name: 'Tier 1', tests: buildTier1Tests() }],
    '2': () => [{ name: 'Tier 2', tests: buildTier2Tests() }],
    '3': () => [{ name: 'Tier 3', tests: buildTier3Tests() }],
    '4': () => [{ name: 'Tier 4', tests: buildTier4Tests() }],
    all: () => [
      { name: 'Tier 1', tests: buildTier1Tests() },
      { name: 'Tier 2', tests: buildTier2Tests() },
      { name: 'Tier 3', tests: buildTier3Tests() },
      { name: 'Tier 4', tests: buildTier4Tests() },
    ],
  };
  const builder = map[tier];
  if (!builder) {
    throw new Error(`Invalid --tier=${tier}. Expected 1|2|3|4|all.`);
  }
  return builder();
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const suites = collectSuites(opts.tier);

  let serverHandle = null;
  let baseUrl = opts.baseUrl;
  if (!baseUrl) {
    serverHandle = opts.selfCheck
      ? await startSelfCheckServer()
      : await startVitePreview(REPO_ROOT);
    baseUrl = serverHandle.url;
  }

  console.log(`E2E Target: ${baseUrl} (${opts.selfCheck ? 'self-check harness' : opts.baseUrl ? 'external url' : 'vite preview'})`);
  console.log(`Screenshots Dir: ${opts.screenshotsDir}`);

  const browser = await launchEdgeBrowser({ headed: opts.headed });
  const startedAt = Date.now();
  let total = 0;
  let passed = 0;
  const failures = [];

  try {
    for (const suite of suites) {
      const tests = opts.filter
        ? suite.tests.filter((t) => t.id.includes(opts.filter) || t.title.includes(opts.filter))
        : suite.tests;
      console.log(`\n=== ${suite.name} (${tests.length} cases) ===`);
      for (const tc of tests) {
        total += 1;
        const t0 = Date.now();
        try {
          await tc.run({ browser, baseUrl, screenshotsDir: opts.screenshotsDir });
          passed += 1;
          console.log(`  [PASS] ${tc.id} (${Date.now() - t0}ms) - ${tc.title}`);
        } catch (err) {
          const msg = err instanceof Error ? err.stack || err.message : String(err);
          failures.push({ id: tc.id, title: tc.title, error: msg });
          console.error(`  [FAIL] ${tc.id} (${Date.now() - t0}ms) - ${tc.title}\n    ${msg.split('\n').join('\n    ')}`);
        }
      }
    }
  } finally {
    await browser.close().catch(() => undefined);
    if (serverHandle) {
      await serverHandle.close().catch(() => undefined);
    }
  }

  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(2);
  console.log(`\n=== E2E Summary ===`);
  console.log(`Total: ${total} | Passed: ${passed} | Failed: ${failures.length} | Duration: ${elapsedSec}s`);
  if (opts.filter && total === 0) {
    console.error(`Error: --filter=${opts.filter} matched 0 test cases across selected tier(s).`);
    process.exitCode = 1;
  } else if (failures.length > 0) {
    console.error(`Failed cases: ${failures.map((f) => f.id).join(', ')}`);
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
