import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const IMG_DIR = path.join(ROOT_DIR, 'node_modules', '@img');
const WASM_PKG_NAME = '@img/sharp-wasm32';
const NATIVE_LINUX_PREFIXES = ['sharp-linux-', 'sharp-libvips-linux-'];

/**
 * Resolves the expected `@img/sharp-wasm32` version from `package-lock.json`, falling back to the
 * `sharp` version range in `package.json`.
 */
function resolveSharpWasmVersion() {
  const lockfilePath = path.join(ROOT_DIR, 'package-lock.json');
  if (fs.existsSync(lockfilePath)) {
    const lockfile = JSON.parse(fs.readFileSync(lockfilePath, 'utf8'));
    const lockedVersion = lockfile.packages?.[`node_modules/${WASM_PKG_NAME}`]?.version;
    if (lockedVersion) return lockedVersion;
  }

  const pkgJsonPath = path.join(ROOT_DIR, 'package.json');
  const pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
  const sharpRange = pkgJson.dependencies?.sharp;
  if (!sharpRange) {
    throw new Error('Unable to resolve sharp version from package.json or package-lock.json');
  }
  return sharpRange.replace(/^[~^]/, '');
}

/** Removes native Linux sharp/libvips packages so sharp cannot load or bundle them. */
function removeNativeLinuxSharpPackages() {
  if (!fs.existsSync(IMG_DIR)) return;

  for (const entry of fs.readdirSync(IMG_DIR)) {
    if (NATIVE_LINUX_PREFIXES.some((prefix) => entry.startsWith(prefix))) {
      const targetPath = path.join(IMG_DIR, entry);
      fs.rmSync(targetPath, { recursive: true, force: true });
      console.log(`Removed native Linux sharp package: @img/${entry}`);
    }
  }
}

/** Resolves the absolute path to `npm-cli.js` without relying on `PATH` lookups. */
function resolveNpmCliPath() {
  if (process.env.npm_execpath && fs.existsSync(process.env.npm_execpath)) {
    return process.env.npm_execpath;
  }

  const nodeDir = path.dirname(process.execPath);
  const candidates = [
    path.resolve(nodeDir, 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    path.resolve(nodeDir, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js')
  ];

  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) {
    throw new Error('Could not locate npm-cli.js relative to Node executable.');
  }
  return found;
}

/** Installs `@img/sharp-wasm32` without modifying `package.json` or `package-lock.json`. */
function ensureSharpWasmInstalled(version) {
  const wasmPkgJson = path.join(IMG_DIR, 'sharp-wasm32', 'package.json');
  if (fs.existsSync(wasmPkgJson)) {
    console.log(`${WASM_PKG_NAME} is already installed.`);
    return;
  }

  const spec = `${WASM_PKG_NAME}@${version}`;
  const npmCliPath = resolveNpmCliPath();
  console.log(`Installing ${spec} for Linux WASM build...`);
  const result = spawnSync(
    process.execPath,
    [npmCliPath, 'install', '--no-save', '--no-package-lock', '--ignore-scripts', spec],
    {
      cwd: ROOT_DIR,
      stdio: 'inherit'
    }
  );

  if (result.status !== 0) {
    throw new Error(`Failed to install ${spec} (exit code ${result.status ?? 'unknown'})`);
  }
}

/**
 * Verifies that `@img/sharp-wasm32` is present, native Linux binaries are absent, and `sharp`
 * initializes cleanly on Linux.
 */
function verifySetup() {
  const wasmPkgJson = path.join(IMG_DIR, 'sharp-wasm32', 'package.json');
  if (!fs.existsSync(wasmPkgJson)) {
    throw new Error(`${WASM_PKG_NAME} was not found after installation.`);
  }

  if (fs.existsSync(IMG_DIR)) {
    const remainingNative = fs
      .readdirSync(IMG_DIR)
      .filter((entry) => NATIVE_LINUX_PREFIXES.some((prefix) => entry.startsWith(prefix)));
    if (remainingNative.length > 0) {
      throw new Error(`Native Linux sharp packages still present: ${remainingNative.join(', ')}`);
    }
  }

  if (process.platform === 'linux') {
    const require = createRequire(import.meta.url);
    const sharp = require('sharp');
    console.log('Verified sharp versions on Linux:', sharp.versions);
  }
}

function main() {
  const version = resolveSharpWasmVersion();
  ensureSharpWasmInstalled(version);
  removeNativeLinuxSharpPackages();
  verifySetup();
}

main();
