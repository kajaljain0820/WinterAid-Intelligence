// Reproducible, cross-platform packager for the WinterAidClaimPickups Lambda.
//
// Usage:
//   node backend/scripts/package-claim-pickups.mjs
//
// What it does:
//   1. Stages ONLY index.mjs, package.json, and package-lock.json into a clean
//      temporary directory (no tests, .env files, docs, or unrelated files).
//   2. Runs `npm ci --omit=dev --ignore-scripts` inside the staging directory
//      so pinned AWS SDK v3 dependencies from package-lock.json are bundled.
//   3. Builds backend/dist/claim-pickups.zip using pure Node.js (node:zlib)
//      with forward-slash POSIX entry paths, sorted entries, and a fixed DOS
//      timestamp for reproducible, Linux-compatible Lambda archives.
//   4. Verifies index.mjs is at the archive root, @aws-sdk packages are
//      present, and no tests/secrets/unrelated files leaked in.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..');
const lambdaDir = path.join(repoRoot, 'backend', 'lambdas', 'claim-pickups');
const distDir = path.join(repoRoot, 'backend', 'dist');
const zipPath = path.join(distDir, 'claim-pickups.zip');

const ALLOWED_TOP_LEVEL = new Set([
  'index.mjs',
  'package.json',
  'package-lock.json',
  'node_modules',
]);

const ALWAYS_FORBIDDEN_PATTERNS = [
  /(^|\/)\.env($|\.)/i,
  /(^|\/)\.git(\/|$)/i,
  /iam-policy\.json$/i,
  /DEPLOYMENT\.md$/i,
];

const APP_FORBIDDEN_PATTERNS = [
  /(^|\/)tests?(\/|$)/i,
  /\.test\.m?js$/i,
];

// Fixed DOS date/time (2026-01-01 00:00:00) for reproducible archive output.
const DOS_TIME = 0x0000;
const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;

// Standard CRC-32 lookup table.
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i += 1) {
  let c = i;
  for (let j = 0; j < 8; j += 1) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function collectFiles(rootDir, currentDir = rootDir, results = []) {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const absPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(rootDir, absPath, results);
    } else if (entry.isFile()) {
      const relPath = path.relative(rootDir, absPath).split(path.sep).join('/');
      results.push({ absPath, relPath });
    }
  }
  return results;
}

function writeZip(files, outputFile) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.relPath, 'utf8');
    const rawData = fs.readFileSync(file.absPath);
    const compressed = zlib.deflateRawSync(rawData, { level: 9 });
    const checksum = crc32(rawData);

    // Local file header (30 bytes + filename)
    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0); // signature
    local.writeUInt16LE(20, 4);         // version needed
    local.writeUInt16LE(0x0800, 6);     // UTF-8 flag
    local.writeUInt16LE(8, 8);          // deflate
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(rawData.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);         // extra len
    nameBuf.copy(local, 30);

    localParts.push(local, compressed);

    // Central directory header (46 bytes + filename)
    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0); // signature
    central.writeUInt16LE(0x0314, 4);     // version made by (Unix, 2.0)
    central.writeUInt16LE(20, 6);         // version needed
    central.writeUInt16LE(0x0800, 8);     // UTF-8 flag
    central.writeUInt16LE(8, 10);         // deflate
    central.writeUInt16LE(DOS_TIME, 12);
    central.writeUInt16LE(DOS_DATE, 14);
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(rawData.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);         // extra len
    central.writeUInt16LE(0, 32);         // comment len
    central.writeUInt16LE(0, 34);         // disk number
    central.writeUInt16LE(0, 36);         // internal attrs
    central.writeUInt32LE((0o100644 << 16) >>> 0, 38); // regular file rw-r--r--
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);

    centralParts.push(central);
    offset += local.length + compressed.length;
  }

  const centralSize = centralParts.reduce((sum, buf) => sum + buf.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  fs.writeFileSync(outputFile, Buffer.concat([...localParts, ...centralParts, eocd]));
}

function readZipEntryNames(buffer) {
  const names = [];
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65557); i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Invalid ZIP: EOCD record not found');
  }
  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  let pos = buffer.readUInt32LE(eocdOffset + 16);
  for (let i = 0; i < totalEntries; i += 1) {
    if (buffer.readUInt32LE(pos) !== 0x02014b50) {
      throw new Error(`Invalid ZIP central directory header at offset ${pos}`);
    }
    const nameLen = buffer.readUInt16LE(pos + 28);
    const extraLen = buffer.readUInt16LE(pos + 30);
    const commentLen = buffer.readUInt16LE(pos + 32);
    names.push(buffer.toString('utf8', pos + 46, pos + 46 + nameLen));
    pos += 46 + nameLen + extraLen + commentLen;
  }
  return names;
}

function run() {
  const required = ['index.mjs', 'package.json', 'package-lock.json'];
  for (const file of required) {
    const abs = path.join(lambdaDir, file);
    if (!fs.existsSync(abs)) {
      throw new Error(`Missing required file: ${abs}`);
    }
  }

  const stagingDir = fs.mkdtempSync(path.join(os.tmpdir(), 'winteraid-claim-pickups-'));
  try {
    for (const file of required) {
      fs.copyFileSync(path.join(lambdaDir, file), path.join(stagingDir, file));
    }

    const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    execFileSync(npmCmd, ['ci', '--omit=dev', '--ignore-scripts'], {
      cwd: stagingDir,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });

    const files = collectFiles(stagingDir);
    files.sort((a, b) => a.relPath.localeCompare(b.relPath));

    for (const file of files) {
      const top = file.relPath.split('/')[0];
      if (!ALLOWED_TOP_LEVEL.has(top)) {
        throw new Error(`Unexpected top-level entry in stage: ${file.relPath}`);
      }
      if (ALWAYS_FORBIDDEN_PATTERNS.some((pattern) => pattern.test(file.relPath))) {
        throw new Error(`Forbidden file detected in stage: ${file.relPath}`);
      }
      if (top !== 'node_modules' && APP_FORBIDDEN_PATTERNS.some((pattern) => pattern.test(file.relPath))) {
        throw new Error(`Forbidden app file detected in stage: ${file.relPath}`);
      }
    }

    fs.mkdirSync(distDir, { recursive: true });
    writeZip(files, zipPath);

    // Verify archive entries.
    const zipBuffer = fs.readFileSync(zipPath);
    const entries = readZipEntryNames(zipBuffer);

    if (!entries.includes('index.mjs')) {
      throw new Error('Verification failed: index.mjs is not at ZIP root');
    }
    if (!entries.includes('package.json')) {
      throw new Error('Verification failed: package.json is not at ZIP root');
    }
    if (!entries.some((e) => e.startsWith('node_modules/@aws-sdk/client-dynamodb/'))) {
      throw new Error('Verification failed: @aws-sdk/client-dynamodb missing from ZIP');
    }
    if (!entries.some((e) => e.startsWith('node_modules/@aws-sdk/lib-dynamodb/'))) {
      throw new Error('Verification failed: @aws-sdk/lib-dynamodb missing from ZIP');
    }
    if (entries.some((e) => e.includes('\\'))) {
      throw new Error('Verification failed: ZIP contains backslash paths');
    }

    const sizeKB = (zipBuffer.length / 1024).toFixed(1);
    console.log(`Packaged ${zipPath} (${entries.length} entries, ${sizeKB} KB)`);
    console.log('Root entries:', Array.from(new Set(entries.map((e) => e.split('/')[0]))).sort().join(', '));
  } finally {
    fs.rmSync(stagingDir, { recursive: true, force: true });
  }
}

run();
