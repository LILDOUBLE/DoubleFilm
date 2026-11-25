import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

// npm installs better-sqlite3 compiled for Node's ABI; Electron loads its own.
// On a mismatch, `db:project:create` dies with ERR_DLOPEN_FAILED
// ("Module did not self-register") and no project can ever be created.
// Probe the binding under the installed Electron; rebuild only when it fails.
const electronBin = path.join(
  rootDir,
  'node_modules',
  'electron',
  'dist',
  process.platform === 'win32' ? 'electron.exe' : 'electron',
);

if (!fs.existsSync(electronBin)) {
  console.log('[rebuild-sqlite] electron not installed; skipping');
  process.exit(0);
}

// Editor terminals (Cursor/VS Code) may leave ELECTRON_RUN_AS_NODE=1 in the
// environment; that would make the probe run plain Node instead of Electron.
const { ELECTRON_RUN_AS_NODE: _ignored, ...cleanEnv } = process.env;

function probe() {
  const result = spawnSync(
    electronBin,
    ['-e', "require('better-sqlite3'); process.stdout.write('ok')"],
    {
      cwd: rootDir,
      encoding: 'utf-8',
      env: { ...cleanEnv, ELECTRON_RUN_AS_NODE: '1' },
    },
  );
  return result.status === 0 && (result.stdout || '').includes('ok');
}

if (probe()) {
  console.log('[rebuild-sqlite] better-sqlite3 matches the Electron ABI');
  process.exit(0);
}

const electronVersion = JSON.parse(
  fs.readFileSync(path.join(rootDir, 'node_modules', 'electron', 'package.json'), 'utf-8'),
).version;

console.log(`[rebuild-sqlite] rebuilding better-sqlite3 for Electron ${electronVersion} ...`);
const rebuild = spawnSync(
  'npm',
  [
    'rebuild',
    'better-sqlite3',
    '--runtime=electron',
    `--target=${electronVersion}`,
    '--dist-url=https://www.electronjs.org/headers',
  ],
  { cwd: rootDir, stdio: 'inherit', env: cleanEnv, shell: process.platform === 'win32' },
);
if (rebuild.status !== 0) process.exit(rebuild.status ?? 1);

if (!probe()) {
  console.error('[rebuild-sqlite] binding still fails to load under Electron');
  process.exit(1);
}
console.log(`[rebuild-sqlite] better-sqlite3 rebuilt for Electron ${electronVersion}`);
