// Builds the Safari app for macOS (xcode/Fakefill), signs it with your Apple Development team,
// installs it and opens it once so Safari registers the extension.
//
//   npm run app                    build, install, open
//   npm run app -- --unsigned      ad-hoc signature: needs Safari's "Allow unsigned extensions"
//   npm run app -- --no-install    only build, into build/
//
// FAKEFILL_TEAM      team ID, when Xcode knows several teams
// FAKEFILL_APP_DIR   install folder (default /Applications, or ~/Applications when not writable)
import { execFileSync, spawnSync } from 'node:child_process';
import { accessSync, constants, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
process.chdir(root);
const unsigned = process.argv.includes('--unsigned');
const install = !process.argv.includes('--no-install');
const PROJECT = 'xcode/Fakefill/Fakefill.xcodeproj';
const LSREGISTER = '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister';

function fail(message) {
  console.error('\n' + message);
  process.exit(1);
}

function read(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return r.status === 0 ? r.stdout : '';
}

// Use Xcode even when xcode-select still points at the Command Line Tools.
if (!process.env.DEVELOPER_DIR && !read('xcode-select', ['-p']).includes('.app/')) {
  process.env.DEVELOPER_DIR = '/Applications/Xcode.app/Contents/Developer';
}
if (!read('xcodebuild', ['-version'])) fail('Xcode not found. Install it, or set DEVELOPER_DIR.');

/** Team IDs of the accounts signed in to Xcode, else of the signing certificates in the keychain. */
function teams() {
  const prefs = read('defaults', ['export', 'com.apple.dt.Xcode', '-']);
  const ids = [...prefs.matchAll(/<key>teamID<\/key>\s*<string>([A-Z0-9]{10})<\/string>/g)].map((m) => m[1]);
  if (ids.length) return [...new Set(ids)];
  const pems = read('security', ['find-certificate', '-a', '-c', 'Apple Development', '-p']).match(/-----BEGIN[\s\S]*?-----END CERTIFICATE-----/g) ?? [];
  const fromCerts = pems.map((pem) => {
    const r = spawnSync('openssl', ['x509', '-noout', '-subject'], { input: pem, encoding: 'utf8' });
    return /OU\s*=\s*([A-Z0-9]{10})/.exec(r.stdout ?? '')?.[1];
  });
  return [...new Set(fromCerts.filter(Boolean))];
}

let signing;
if (unsigned) {
  signing = ['CODE_SIGN_STYLE=Manual', 'CODE_SIGN_IDENTITY=-'];
} else {
  const found = process.env.FAKEFILL_TEAM ? [process.env.FAKEFILL_TEAM] : teams();
  if (!found.length) {
    fail('No signing team found. In Xcode → Settings → Accounts, add your Apple ID (a free one is enough), then run this again.\n' +
      'If Xcode already lists a team, pass its ID: FAKEFILL_TEAM=XXXXXXXXXX npm run app');
  }
  if (found.length > 1) fail('Several teams found: ' + found.join(', ') + '.\nChoose one: FAKEFILL_TEAM=' + found[0] + ' npm run app');
  signing = ['DEVELOPMENT_TEAM=' + found[0], '-allowProvisioningUpdates'];
}

execFileSync(process.execPath, ['scripts/build.mjs'], { stdio: 'inherit' });

// The project lists dist/ files one by one, so a new file has to be added to it.
const project = readFileSync(PROJECT + '/project.xcproj', 'utf8');
const unlisted = readdirSync('dist').filter((f) => !f.endsWith('.map') && !f.startsWith('.') && !project.includes('dist/' + f + '"'));
if (unlisted.length) fail('Not in the Xcode project: ' + unlisted.join(', ') + '.\nAdd them to "Shared (Extension)/Resources" for both extension targets.');

const { version } = JSON.parse(readFileSync('dist/manifest.json', 'utf8'));
console.log('\nBuilding Fakefill ' + version + (unsigned ? ' (unsigned)' : '') + '…');
const built = spawnSync('xcodebuild', [
  '-project', PROJECT, '-scheme', 'Fakefill (macOS)', '-configuration', 'Release', '-destination', 'generic/platform=macOS',
  '-derivedDataPath', 'build/xcode', '-quiet', ...signing, 'MARKETING_VERSION=' + version, 'CURRENT_PROJECT_VERSION=' + version, 'build',
], { stdio: 'inherit' });
if (built.status !== 0) fail('xcodebuild failed.');

const app = resolve('build/xcode/Build/Products/Release/Fakefill.app');
execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' });
// Building registers this copy too; Safari must only know the installed one.
spawnSync(LSREGISTER, ['-u', app]);
if (!install) {
  console.log('Built ' + app);
  process.exit(0);
}

function writable(dir) {
  try {
    accessSync(dir, constants.W_OK);
    return true;
  } catch {
    return false;
  }
}
const dir = process.env.FAKEFILL_APP_DIR ?? (writable('/Applications') ? '/Applications' : join(homedir(), 'Applications'));
const target = join(dir, 'Fakefill.app');
if (existsSync(target)) {
  const id = read('defaults', ['read', join(target, 'Contents/Info'), 'CFBundleIdentifier']).trim();
  if (!id.startsWith('local.fakefill.')) fail(target + ' is a different app (' + (id || 'unknown') + '); not replacing it.');
  spawnSync('osascript', ['-e', 'if application id "' + id + '" is running then tell application id "' + id + '" to quit']);
  rmSync(target, { recursive: true });
}
mkdirSync(dir, { recursive: true });
execFileSync('ditto', [app, target]);
rmSync(app, { recursive: true });
execFileSync('open', [target]);
console.log('Installed ' + target + '\nFirst time: turn Fakefill on in Safari → Settings → Extensions and allow it on every website.');
