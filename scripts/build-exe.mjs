import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { build as esbuild } from 'esbuild';

const ROOT = process.cwd();
const DIST_DIR = path.resolve(ROOT, 'dist');
const BUILD_SEA_DIR = path.resolve(ROOT, 'build-sea');
const RELEASE_DIR = path.resolve(ROOT, 'release');
const BUNDLE_ONLY = process.argv.includes('--bundle-only');

const MIME_BY_EXT = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.wasm': 'application/wasm',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_BY_EXT[ext] || 'application/octet-stream';
}

function runCmd(command, args, opts = {}) {
  const isWin = process.platform === 'win32';
  const useShell = isWin && (command === 'npm' || command === 'npx');
  execFileSync(command, args, {
    cwd: ROOT,
    stdio: 'inherit',
    shell: useShell,
    ...opts,
  });
}

async function walkFiles(dir, baseDir = dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await walkFiles(full, baseDir)));
    } else if (entry.isFile()) {
      const rel = path.relative(baseDir, full).split(path.sep).join('/');
      results.push({ full, rel });
    }
  }
  return results;
}

async function packFrontendAndRuntimeAssets() {
  const assetMap = {};
  const distFiles = await walkFiles(DIST_DIR);

  for (const file of distFiles) {
    const buf = await fs.readFile(file.full);
    assetMap[`/${file.rel}`] = {
      mime: getMimeType(file.full),
      b64: buf.toString('base64'),
    };
  }

  // Ensure starter sticker PNGs are embedded even if not already inside dist/
  const starterDir = path.resolve(ROOT, 'src/assets/stickers');
  try {
    const starterFiles = await walkFiles(starterDir);
    for (const file of starterFiles) {
      const key = `/src/assets/stickers/${file.rel}`;
      if (!assetMap[key]) {
        const buf = await fs.readFile(file.full);
        assetMap[key] = {
          mime: getMimeType(file.full),
          b64: buf.toString('base64'),
        };
      }
    }
  } catch {
    // Starter folder optional
  }

  // Embed Baileys core WASM crypto binaries and copy alongside bundle for non-SEA testing
  const baileysWasmDir = path.resolve(ROOT, 'node_modules/@whiskeysockets/baileys-core/dist/wasm');
  try {
    const wasmFiles = await walkFiles(baileysWasmDir);
    const outWasmDir = path.resolve(BUILD_SEA_DIR, 'wasm');
    await fs.mkdir(outWasmDir, { recursive: true });
    for (const file of wasmFiles) {
      if (!file.rel.endsWith('.wasm')) continue;
      const buf = await fs.readFile(file.full);
      assetMap[`/__sea_wasm/${path.basename(file.rel)}`] = {
        mime: 'application/wasm',
        b64: buf.toString('base64'),
      };
      await fs.writeFile(path.resolve(outWasmDir, path.basename(file.rel)), buf);
    }
  } catch {
    // Optional if baileys-core structure changes
  }

  // Embed standalone intro animation if present
  const introPath = path.resolve(ROOT, 'voxdrop-intro.html');
  try {
    const introBuf = await fs.readFile(introPath);
    assetMap['/voxdrop-intro.html'] = {
      mime: 'text/html; charset=utf-8',
      b64: introBuf.toString('base64'),
    };
  } catch {
    // Optional intro file
  }

  const assetsJsonPath = path.resolve(BUILD_SEA_DIR, 'assets.json');
  await fs.writeFile(assetsJsonPath, JSON.stringify(assetMap), 'utf8');
  return { assetsJsonPath, count: Object.keys(assetMap).length };
}

// Synchronous SEA bootstrap injected before any bundled module runs so Baileys WASM resolves cleanly
const SEA_BOOTSTRAP_BANNER = `/* VOXDROP Single-Executable Bundle (Created by Chamalsha Liyanage) */
(function __voxdropBootstrapSeaWasm() {
  var __fs = require("node:fs");
  var __path = require("node:path");
  var __url = require("node:url");
  var __isSea = false;
  try {
    var __sea = require("node:sea");
    if (typeof __sea.isSea === "function" && __sea.isSea()) {
      __isSea = true;
      var __raw = __sea.getAsset("assets.json", "utf8");
      var __assets = JSON.parse(__raw);
      var __wasmOut = __path.resolve(process.cwd(), ".data", "wasm");
      __fs.mkdirSync(__wasmOut, { recursive: true });
      var __keys = Object.keys(__assets);
      for (var __i = 0; __i < __keys.length; __i++) {
        var __k = __keys[__i];
        if (__k.indexOf("/__sea_wasm/") === 0) {
          var __name = __path.basename(__k);
          var __target = __path.resolve(__wasmOut, __name);
          if (!__fs.existsSync(__target)) {
            __fs.writeFileSync(__target, Buffer.from(__assets[__k].b64, "base64"));
          }
        }
      }
      globalThis.__voxdropImportMetaUrl = __url.pathToFileURL(
        __path.resolve(process.cwd(), ".data", "voxdrop-entry.cjs")
      ).href;
    }
  } catch (_err) {}
  if (!__isSea) {
    globalThis.__voxdropImportMetaUrl = __url.pathToFileURL(__filename).href;
  }
})();`;

async function bundleServer() {
  const outFile = path.resolve(BUILD_SEA_DIR, 'voxdrop-bundle.cjs');
  await esbuild({
    entryPoints: [path.resolve(ROOT, 'server.ts')],
    outfile: outFile,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    minify: false,
    logLevel: 'warning',
    external: [
      'vite',
      'bufferutil',
      'utf-8-validate',
      'jimp',
      'sharp',
      'link-preview-js',
      'qrcode-terminal',
    ],
    define: {
      'process.env.VOXDROP_SEA_BUNDLE': '"1"',
      'import.meta.url': 'globalThis.__voxdropImportMetaUrl',
    },
    banner: {
      js: SEA_BOOTSTRAP_BANNER,
    },
  });
  return outFile;
}

async function main() {
  console.log('');
  console.log('VOXDROP Single-File Executable Builder');
  console.log('======================================');

  // Step 1: Build frontend + PWA service worker into dist/
  console.log('[1/4] Building frontend and PWA assets...');
  runCmd('npm', ['run', 'build']);

  await fs.rm(BUILD_SEA_DIR, { recursive: true, force: true });
  await fs.mkdir(BUILD_SEA_DIR, { recursive: true });

  // Step 2: Pack dist/ + starter stickers + Baileys WASM into assets.json
  console.log('[2/4] Packing frontend, PWA icons, starter stickers, and crypto WASM...');
  const { assetsJsonPath, count } = await packFrontendAndRuntimeAssets();
  const assetsStat = await fs.stat(assetsJsonPath);
  console.log(`      Embedded ${count} files (${(assetsStat.size / 1024).toFixed(1)} KB).`);

  // Step 3: Bundle Express + Baileys + media processor into one CommonJS file
  console.log('[3/4] Bundling server into build-sea/voxdrop-bundle.cjs...');
  const bundlePath = await bundleServer();
  const bundleStat = await fs.stat(bundlePath);
  console.log(`      Server bundle ready (${(bundleStat.size / 1024 / 1024).toFixed(2)} MB).`);

  if (BUNDLE_ONLY) {
    console.log('');
    console.log('Bundle-only verification complete!');
    console.log(`  Bundle: ${path.relative(ROOT, bundlePath)}`);
    console.log(`  Assets: ${path.relative(ROOT, assetsJsonPath)}`);
    return;
  }

  // Step 4: Compile Node.js Single Executable Application (SEA)
  console.log('[4/4] Packaging single standalone executable via Node.js SEA...');
  const blobPath = path.resolve(BUILD_SEA_DIR, 'sea-prep.blob');
  const seaConfigPath = path.resolve(BUILD_SEA_DIR, 'sea-config.json');

  const seaConfig = {
    main: path.relative(ROOT, bundlePath).split(path.sep).join('/'),
    output: path.relative(ROOT, blobPath).split(path.sep).join('/'),
    disableExperimentalSEAWarning: true,
    useSnapshot: false,
    useCodeCache: false,
    assets: {
      'assets.json': path.relative(ROOT, assetsJsonPath).split(path.sep).join('/'),
    },
  };
  await fs.writeFile(seaConfigPath, JSON.stringify(seaConfig, null, 2), 'utf8');

  runCmd(process.execPath, ['--experimental-sea-config', seaConfigPath]);

  await fs.mkdir(RELEASE_DIR, { recursive: true });
  const exeName = process.platform === 'win32' ? 'VOXDROP.exe' : 'voxdrop';
  const outExePath = path.resolve(RELEASE_DIR, exeName);
  await fs.copyFile(process.execPath, outExePath);

  if (process.platform === 'darwin') {
    runCmd('codesign', ['--remove-signature', outExePath]);
  }

  const postjectArgs = [
    '--yes',
    'postject',
    outExePath,
    'NODE_SEA_BLOB',
    blobPath,
    '--sentinel-fuse',
    'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2',
    '--overwrite',
  ];
  if (process.platform === 'darwin') {
    postjectArgs.push('--macho-segment-name', 'NODE_SEA');
  }
  runCmd('npx', postjectArgs);

  if (process.platform === 'darwin') {
    runCmd('codesign', ['--sign', '-', outExePath]);
  } else if (process.platform !== 'win32') {
    await fs.chmod(outExePath, 0o755);
  }

  const finalStat = await fs.stat(outExePath);
  console.log('');
  console.log('Done! Standalone executable created:');
  console.log(`  ${path.relative(ROOT, outExePath)} (${(finalStat.size / 1024 / 1024).toFixed(1)} MB)`);
  console.log('');
  console.log('How to run:');
  if (process.platform === 'win32') {
    console.log('  Double-click release\\VOXDROP.exe — your browser opens automatically.');
    console.log('  Tip: Install FFmpeg (winget install Gyan.FFmpeg) or place ffmpeg.exe beside VOXDROP.exe.');
  } else {
    console.log('  Run ./release/voxdrop — your browser opens automatically.');
    console.log('  Note: Run "npm run build:exe" on Windows to generate VOXDROP.exe for Windows.');
  }
  console.log('');
}

main().catch((err) => {
  console.error('\nFailed to build standalone executable:', err);
  process.exit(1);
});
