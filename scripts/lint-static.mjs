import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SOURCE_DIRS = ['components', 'api', 'lib', 'services', 'context', 'db', 'workers'];
const EXTRA_SOURCE_FILES = ['App.tsx', 'types.ts'];
const UI_DIRS = ['components'];
const EXTS = new Set(['.ts', '.tsx', '.js', '.jsx', '.css']);

function walk(dir, out = []) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const name of entries) {
    if (name === 'node_modules' || name === 'dist' || name === 'index.js') continue;
    const full = path.join(dir, name);
    const stat = statSync(full);
    if (stat.isDirectory()) walk(full, out);
    else if (EXTS.has(path.extname(name))) out.push(full);
  }
  return out;
}

const sourceFiles = [
  ...SOURCE_DIRS.flatMap((dir) => walk(path.join(ROOT, dir))),
  ...EXTRA_SOURCE_FILES.map((f) => path.join(ROOT, f)).filter((p) => {
    try {
      return statSync(p).isFile();
    } catch {
      return false;
    }
  }),
];
const uiFiles = [
  ...UI_DIRS.flatMap((dir) => walk(path.join(ROOT, dir))),
  path.join(ROOT, 'index.css'),
];

const RULES = [
  {
    name: 'no-transition-all',
    files: uiFiles,
    regex: /\btransition-all\b|transition\s*:\s*all\b/g,
    message: 'Name transitioned properties explicitly instead of transition-all',
  },
  {
    name: 'no-overflow-x-hidden',
    files: uiFiles,
    regex: /\boverflow-x-hidden\b|overflow-x\s*:\s*hidden\b/g,
    message: 'Use overflow-x-clip instead of overflow-x-hidden',
  },
  {
    name: 'no-placeholders-or-unsafe',
    files: sourceFiles,
    regex: /\b(TODO|FIXME|HACK|XXX)\b|localStorage\.clear\s*\(|\beval\s*\(|dangerouslySetInnerHTML/g,
    message: 'Remove placeholder comments, localStorage.clear(), eval(), or dangerouslySetInnerHTML',
  },
  {
    name: 'no-empty-catch',
    files: sourceFiles,
    regex: /catch\s*(?:\([^)]*\))?\s*\{\s*\}/g,
    message: 'Empty catch block swallows errors silently',
  },
  {
    name: 'no-vite-secret-env',
    files: sourceFiles,
    regex: /VITE_[A-Z0-9_]*(SECRET|TOKEN|PRIVATE_KEY|PASSWORD|API_KEY)\b/g,
    message: 'Never expose secrets via VITE_* browser env vars',
  },
  {
    name: 'no-hardcoded-creds',
    files: sourceFiles,
    regex: /\b(?:gsk_[A-Za-z0-9]{16,}|AIza[0-9A-Za-z_-]{25,}|sk-[A-Za-z0-9]{20,})\b/g,
    message: 'Possible hardcoded API secret detected',
  },
  {
    name: 'no-explicit-any',
    files: sourceFiles,
    regex: /(?::\s*any\b|\bas\s+any\b|[<,]\s*any\s*[>,]|\bany\[\])/g,
    message: 'Use unknown, DbRow, or an explicit interface instead of any',
  },
];

const failures = [];

for (const rule of RULES) {
  for (const file of rule.files) {
    const content = readFileSync(file, 'utf8');
    const lines = content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (rule.name === 'no-placeholders-or-unsafe' && /^\s*\/\//.test(line) && !/TODO|FIXME|HACK|XXX/.test(line)) {
        continue;
      }
      if (rule.regex.test(line)) {
        failures.push({
          rule: rule.name,
          file: path.relative(ROOT, file),
          line: i + 1,
          message: rule.message,
        });
      }
      rule.regex.lastIndex = 0;
    }
  }
}

// Enforce AI guardrail imports & system prompt rules across 100% of api/_routes/ai/*.ts
const aiRoutesDir = path.join(ROOT, 'api/_routes/ai');
for (const name of readdirSync(aiRoutesDir)) {
  if (!name.endsWith('.ts')) continue;
  const full = path.join(aiRoutesDir, name);
  const content = readFileSync(full, 'utf8');
  if (!/\bUNTRUSTED_DATA_SYSTEM_RULE\b/.test(content) || !/\b(fenceUntrustedData|redactPiiForAi)\s*\(/.test(content)) {
    failures.push({
      rule: 'ai-route-guardrails',
      file: path.relative(ROOT, full),
      line: 1,
      message: 'Every AI route must wire UNTRUSTED_DATA_SYSTEM_RULE and fenceUntrustedData/redactPiiForAi',
    });
  }
}

if (failures.length > 0) {
  for (const f of failures) {
    console.error(`[${f.rule}] ${f.file}:${f.line} — ${f.message}`);
  }
  process.exit(1);
}

console.log(`static lint ok (${sourceFiles.length} source files, ${uiFiles.length} UI files checked)`);
