import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

// Standard IEEE 802.3 CRC-32 lookup table
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function dosDateTime(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, date.getFullYear());
  const dosDate = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  return { dosTime, dosDate };
}

export interface ZipEntry {
  name: string;
  data: Buffer;
}

/**
 * Pure Node.js PKZIP writer (DEFLATE with UTF-8 filename flag).
 * Produces standard .zip archives readable by Windows Explorer, macOS Finder, Linux unzip, and VS Code.
 */
export function buildZipBuffer(entries: ZipEntry[]): Buffer {
  const now = new Date();
  const { dosTime, dosDate } = dosDateTime(now);

  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const cleanName = entry.name.replace(/\\/g, '/').replace(/^\/+/, '');
    const nameBuf = Buffer.from(cleanName, 'utf8');
    const uncompressed = entry.data;
    const checksum = crc32(uncompressed);

    // Use DEFLATE when it shrinks or for text files; store tiny/already-compressed files cleanly
    const deflated = zlib.deflateRawSync(uncompressed, { level: 6 });
    const useDeflate = deflated.length < uncompressed.length;
    const compressed = useDeflate ? deflated : uncompressed;
    const method = useDeflate ? 8 : 0;

    // Local file header (30 bytes + name)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // Signature
    localHeader.writeUInt16LE(20, 4); // Version needed (2.0)
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(uncompressed.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // Extra length

    localParts.push(localHeader, nameBuf, compressed);

    // Central directory header (46 bytes + name)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // Signature
    centralHeader.writeUInt16LE(20, 4); // Version made by
    centralHeader.writeUInt16LE(20, 6); // Version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(uncompressed.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // Extra length
    centralHeader.writeUInt16LE(0, 32); // Comment length
    centralHeader.writeUInt16LE(0, 34); // Disk start
    centralHeader.writeUInt16LE(0, 36); // Internal attrs
    centralHeader.writeUInt32LE(0, 38); // External attrs
    centralHeader.writeUInt32LE(offset, 42); // Local header offset

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDirBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // End of central directory signature
  eocd.writeUInt16LE(0, 4); // Disk number
  eocd.writeUInt16LE(0, 6); // Start disk
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDirBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20); // Comment length

  return Buffer.concat([...localParts, centralDirBuf, eocd]);
}

const ROOT_FILES = [
  'package.json',
  'tsconfig.json',
  'vite.config.ts',
  'index.html',
  'metadata.json',
  '.env.example',
  '.gitignore',
  'server.ts',
];

const INCLUDE_DIRS = ['src', 'server', 'public'];
const SKIP_BASENAMES = new Set(['.DS_Store', 'Thumbs.db', '.env', '.env.local']);

function collectDir(rootDir: string, relDir: string, out: ZipEntry[], maxFileBytes = 15 * 1024 * 1024) {
  const absDir = path.join(rootDir, relDir);
  if (!fs.existsSync(absDir)) return;
  const items = fs.readdirSync(absDir, { withFileTypes: true });
  for (const item of items) {
    if (SKIP_BASENAMES.has(item.name)) continue;
    const relPath = `${relDir}/${item.name}`;
    const absPath = path.join(rootDir, relPath);
    if (item.isDirectory()) {
      collectDir(rootDir, relPath, out, maxFileBytes);
    } else if (item.isFile()) {
      try {
        const stat = fs.statSync(absPath);
        if (stat.size > maxFileBytes) continue;
        out.push({ name: `gsh-management-system/${relPath}`, data: fs.readFileSync(absPath) });
      } catch {
        // skip unreadable file
      }
    }
  }
}

const VSCODE_README = `# GSH Management System (Gonoshastho Homeo) — VS Code Setup

This ZIP contains the complete full-stack source code (React + Vite + Express + TypeScript PWA) ready for both **VS Code** and **Android APK** builds.

## How to Run in VS Code

1. **Extract** this ZIP folder to your computer (e.g., \`Desktop/gsh-management-system\`).
2. **Open VS Code** → **File** → **Open Folder...** → select \`gsh-management-system\`.
3. Open the VS Code Terminal (\`Ctrl + \`\` or \`Cmd + \`\`):
   \`\`\`bash
   npm install
   npm run dev
   \`\`\`
4. Open your browser at:
   \`\`\`
   http://localhost:3000
   \`\`\`
5. On first run, copy \`.env.example\` to \`.env\` and configure any optional keys (such as \`GEMINI_API_KEY\` or OAuth settings) if you want AI / OAuth features.

## Build Android .APK
See **\`README-ANDROID-APK.md\`** in this folder for step-by-step instructions (both **Capacitor + Android Studio** and **PWABuilder / Bubblewrap TWA**).

## Restore Your Existing Live Data (Optional)
For security, live passwords/sessions (\`data/\`) are excluded from this ZIP.
To move your campaigns, payments, and team leaders to VS Code:
- Download a **Drive Backup (.json)** from **Bill Done Summary** or **Reports** in the live app, then import it via **Link Data for Whole App Update** in your local copy.

## Production Build
\`\`\`bash
npm run build
npm start
\`\`\`
`;

const CAPACITOR_CONFIG_JSON = JSON.stringify(
  {
    appId: 'com.gonoshastho.homeo.gsh',
    appName: 'GSH Homeo',
    webDir: 'dist',
    bundledWebRuntime: false,
    server: {
      androidScheme: 'https',
    },
    android: {
      allowMixedContent: false,
      captureInput: true,
      backgroundColor: '#103D2B',
    },
  },
  null,
  2
);

const ANDROID_APK_README = `# Android .APK Build Guide — GSH Management System

This project includes \`capacitor.config.json\` and full PWA assets (\`pwa-192x192.png\`, \`pwa-512x512.png\`, \`pwa-maskable-512x512.png\`) so you can build an Android \`.apk\` cleanly without errors.

## Important Note About the Backend Server
This app has a real Express backend (\`server.ts\`) for login, Admin security, real-time SSE sync, Excel/PDF processing, and data storage.
When creating an Android \`.apk\`, your APK connects to your **published HTTPS server URL**:
\`https://ais-pre-ole2om5lhuvzsjljz6wqsv-422410464065.asia-northeast1.run.app\`

---

## Option 1: Fastest .APK (Capacitor + Live Published URL) — Recommended

1. In VS Code Terminal (inside the extracted \`gsh-management-system\` folder), run:
   \`\`\`bash
   npm install
   npm install @capacitor/core @capacitor/cli @capacitor/android
   \`\`\`
2. Open \`capacitor.config.json\` and set your live HTTPS URL inside \`"server"\`:
   \`\`\`json
   "server": {
     "url": "https://ais-pre-ole2om5lhuvzsjljz6wqsv-422410464065.asia-northeast1.run.app",
     "cleartext": false,
     "androidScheme": "https"
   }
   \`\`\`
3. Create the Android project and open Android Studio:
   \`\`\`bash
   npx cap add android
   npx cap sync android
   npx cap open android
   \`\`\`
4. In **Android Studio**:
   - Wait for Gradle sync to finish.
   - Click **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
   - Your installable file will be generated at:
     \`android/app/build/outputs/apk/debug/app-debug.apk\`

---

## Option 2: Bundled Frontend + Remote API (\`VITE_API_BASE_URL\`)

If you want the React UI bundled directly inside the APK while calling your live backend:
1. Create \`.env\` in the project root:
   \`\`\`env
   VITE_API_BASE_URL=https://ais-pre-ole2om5lhuvzsjljz6wqsv-422410464065.asia-northeast1.run.app
   \`\`\`
2. Run:
   \`\`\`bash
   npm install
   npm run build
   npm install @capacitor/core @capacitor/cli @capacitor/android
   npx cap add android
   npx cap sync android
   npx cap open android
   \`\`\`
3. Build the APK inside **Android Studio** (**Build → Build APK(s)**).

---

## Option 3: No-Code APK via PWABuilder / Bubblewrap (TWA)

Because this app has a valid PWA manifest (\`/manifest.webmanifest\`) and maskable icons:
- Visit **https://www.pwabuilder.com/** and paste your published HTTPS URL, then choose **Package for Android → Download APK**.
- Or use Google's Bubblewrap CLI:
  \`\`\`bash
  npx @bubblewrap/cli init --manifest=https://ais-pre-ole2om5lhuvzsjljz6wqsv-422410464065.asia-northeast1.run.app/manifest.webmanifest
  npx @bubblewrap/cli build
  \`\`\`

## Android Camera & Gallery Permissions
This app uses standard HTML file inputs (\`accept="image/*"\` and \`capture="user"\` / \`capture="environment"\`) so Android WebView lets Members and Team Leaders pick photos from Gallery or Camera. In \`android/app/src/main/AndroidManifest.xml\`, make sure \`android.permission.CAMERA\` is present if you want direct camera access inside the APK.
`;

export function buildSourceProjectZip(rootDir = process.cwd()): { buffer: Buffer; fileCount: number } {
  const entries: ZipEntry[] = [];

  for (const relFile of ROOT_FILES) {
    const abs = path.join(rootDir, relFile);
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
      entries.push({
        name: `gsh-management-system/${relFile}`,
        data: fs.readFileSync(abs),
      });
    }
  }

  for (const dir of INCLUDE_DIRS) {
    collectDir(rootDir, dir, entries);
  }

  entries.push({
    name: 'gsh-management-system/capacitor.config.json',
    data: Buffer.from(CAPACITOR_CONFIG_JSON, 'utf8'),
  });
  entries.push({
    name: 'gsh-management-system/README-VSCODE.md',
    data: Buffer.from(VSCODE_README, 'utf8'),
  });
  entries.push({
    name: 'gsh-management-system/README-ANDROID-APK.md',
    data: Buffer.from(ANDROID_APK_README, 'utf8'),
  });

  return {
    buffer: buildZipBuffer(entries),
    fileCount: entries.length,
  };
}
