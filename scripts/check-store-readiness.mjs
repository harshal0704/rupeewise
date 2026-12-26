import { readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const errors = [];

const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const expectedAppId = 'app.rupeewise.mobile';

// 1. Validate Android assetlinks.json
const assetLinksPath = path.join(ROOT, 'public/.well-known/assetlinks.json');
try {
  const assetLinks = JSON.parse(readFileSync(assetLinksPath, 'utf8'));
  if (!Array.isArray(assetLinks) || assetLinks.length === 0) {
    errors.push('assetlinks.json must be a non-empty JSON array');
  } else {
    const entry = assetLinks.find((e) => e?.target?.package_name === expectedAppId);
    if (!entry) {
      errors.push(`assetlinks.json missing entry for package_name "${expectedAppId}"`);
    } else {
      const fps = entry?.target?.sha256_cert_fingerprints;
      const sha256Re = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;
      if (!Array.isArray(fps) || fps.length === 0) {
        errors.push('assetlinks.json sha256_cert_fingerprints must be a non-empty array');
      } else {
        for (const fp of fps) {
          if (typeof fp !== 'string' || /REPLACE_WITH/i.test(fp) || !sha256Re.test(fp)) {
            errors.push(`assetlinks.json has invalid/placeholder SHA-256 fingerprint: "${fp}"`);
          }
        }
      }
    }
  }
} catch (err) {
  errors.push(`Failed to read/parse assetlinks.json: ${err.message}`);
}

// 2. Validate iOS apple-app-site-association
const aasaPath = path.join(ROOT, 'public/.well-known/apple-app-site-association');
try {
  const aasa = JSON.parse(readFileSync(aasaPath, 'utf8'));
  const appIdRe = new RegExp(`^[A-Z0-9]{10}\\.${expectedAppId.replace(/\./g, '\\.')}$`);
  const details = aasa?.applinks?.details;
  if (!Array.isArray(details) || details.length === 0) {
    errors.push('apple-app-site-association applinks.details must be non-empty');
  } else {
    for (const d of details) {
      if (typeof d?.appID !== 'string' || /REPLACE_TEAM_ID/i.test(d.appID) || !appIdRe.test(d.appID)) {
        errors.push(`apple-app-site-association invalid/placeholder appID: "${d?.appID}"`);
      }
    }
  }
  const webCreds = aasa?.webcredentials?.apps;
  if (Array.isArray(webCreds)) {
    for (const id of webCreds) {
      if (typeof id !== 'string' || /REPLACE_TEAM_ID/i.test(id) || !appIdRe.test(id)) {
        errors.push(`apple-app-site-association invalid/placeholder webcredentials app: "${id}"`);
      }
    }
  }
} catch (err) {
  errors.push(`Failed to read/parse apple-app-site-association: ${err.message}`);
}

// 3. Validate capacitor.config.ts appId parity
const capCfg = readFileSync(path.join(ROOT, 'capacitor.config.ts'), 'utf8');
if (!capCfg.includes(`appId: '${expectedAppId}'`)) {
  errors.push(`capacitor.config.ts appId does not match "${expectedAppId}"`);
}

// 4. Optional native version check (report mismatch against package.json)
try {
  const gradle = readFileSync(path.join(ROOT, 'android/app/build.gradle'), 'utf8');
  const match = gradle.match(/versionName\s+"([^"]+)"/);
  if (match && match[1] !== pkg.version) {
    errors.push(`android/app/build.gradle versionName "${match[1]}" != package.json version "${pkg.version}"`);
  }
} catch {
  // android directory optional in web-only checkouts
}

try {
  const pbx = readFileSync(path.join(ROOT, 'ios/App/App.xcodeproj/project.pbxproj'), 'utf8');
  const match = pbx.match(/MARKETING_VERSION\s*=\s*([^;]+);/);
  if (match && match[1].trim() !== pkg.version) {
    errors.push(`ios MARKETING_VERSION "${match[1].trim()}" != package.json version "${pkg.version}"`);
  }
} catch {
  // ios directory optional in web-only checkouts
}

if (errors.length > 0) {
  console.error('Store release readiness checks failed:');
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}

console.log(`store readiness ok (appId=${expectedAppId}, version=${pkg.version})`);
