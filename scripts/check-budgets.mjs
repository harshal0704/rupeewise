import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const API_BUNDLE_BUDGET_BYTES = 380 * 1024;
const LAZY_CHUNK_BUDGET_BYTES = 60 * 1024; // tightened as screens decompose toward 38 kB

const errors = [];

const apiBundlePath = path.join(ROOT, 'api/index.js');
try {
  const size = statSync(apiBundlePath).size;
  const kb = (size / 1024).toFixed(1);
  if (size > API_BUNDLE_BUDGET_BYTES) {
    errors.push(`api/index.js is ${kb} kB (exceeds ${(API_BUNDLE_BUDGET_BYTES / 1024).toFixed(0)} kB budget)`);
  } else {
    console.log(`[budget] api/index.js: ${kb} kB / ${(API_BUNDLE_BUDGET_BYTES / 1024).toFixed(0)} kB`);
  }
} catch {
  errors.push('api/index.js not found — run npm run build first');
}

const assetsDir = path.join(ROOT, 'dist/assets');
try {
  const files = readdirSync(assetsDir).filter((f) => f.endsWith('.js'));
  const routeChunks = files.filter((f) => !f.startsWith('vendor-') && !f.startsWith('index-') && !f.startsWith('workbox-'));
  let largest = { name: '', size: 0 };
  for (const file of routeChunks) {
    const size = statSync(path.join(assetsDir, file)).size;
    if (size > largest.size) largest = { name: file, size };
    if (size > LAZY_CHUNK_BUDGET_BYTES) {
      errors.push(`Lazy chunk ${file} is ${(size / 1024).toFixed(1)} kB (exceeds ${(LAZY_CHUNK_BUDGET_BYTES / 1024).toFixed(0)} kB budget)`);
    }
  }
  const initialPatterns = [/^index-/, /^vendor-react-/, /^vendor-auth-/, /^vendor-icons-/, /^Layout-/];
  let initialBytes = 0;
  for (const file of files) {
    if (initialPatterns.some((re) => re.test(file))) {
      initialBytes += statSync(path.join(assetsDir, file)).size;
    }
  }
  console.log(`[budget] initial shell JS (raw): ${(initialBytes / 1024).toFixed(1)} kB (stretch target <= 460 kB)`);
  console.log(`[budget] largest lazy chunk: ${largest.name} (${(largest.size / 1024).toFixed(1)} kB / ${(LAZY_CHUNK_BUDGET_BYTES / 1024).toFixed(0)} kB)`);
} catch {
  errors.push('dist/assets not found — run npm run build first');
}

if (errors.length > 0) {
  for (const err of errors) console.error(`[budget-fail] ${err}`);
  process.exit(1);
}

console.log('[budget] all bundle budgets ok');
