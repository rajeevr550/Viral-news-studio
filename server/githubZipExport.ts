import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

interface ZipInputFile {
  relPath: string;
  content: Buffer;
  mtime: Date;
}

const EXCLUDED_DIRS = new Set([
  "node_modules",
  "dist",
  "build",
  "coverage",
  "data",
  ".git",
  ".aistudio",
  ".vscode",
  ".idea",
  ".cache",
  "tmp",
]);

const EXCLUDED_REL_PREFIXES = ["public/assets/aistudio/", "data/"];

const MAX_SINGLE_FILE_BYTES = 2 * 1024 * 1024;
const MAX_TOTAL_RAW_BYTES = 20 * 1024 * 1024;
const MAX_FILES = 400;

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function computeCrc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function toDosTimeDate(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, Math.min(2107, date.getFullYear()));
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);

  const dosTime = (hours << 11) | (minutes << 5) | seconds;
  const dosDate = ((year - 1980) << 9) | (month << 5) | day;
  return { dosTime, dosDate };
}

function isSensitiveOrExcludedFile(relPosix: string, fileName: string): boolean {
  const lowerName = fileName.toLowerCase();
  if (lowerName === ".ds_store" || lowerName === "thumbs.db") return true;
  if (lowerName === ".vault-key" || lowerName === "studio-store.json") return true;
  if (lowerName === ".env" || (lowerName.startsWith(".env.") && lowerName !== ".env.example")) {
    return true;
  }
  if (
    lowerName.endsWith(".log") ||
    lowerName.endsWith(".pem") ||
    lowerName.endsWith(".key") ||
    lowerName.endsWith(".p12") ||
    lowerName.endsWith(".tmp")
  ) {
    return true;
  }
  return EXCLUDED_REL_PREFIXES.some((prefix) => relPosix.startsWith(prefix));
}

function buildZipArchive(files: ZipInputFile[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.relPath, "utf8");
    const crc = computeCrc32(file.content);
    const compressed = zlib.deflateRawSync(file.content, { level: 6 });
    const useDeflate = compressed.length < file.content.length;
    const payload = useDeflate ? compressed : file.content;
    const method = useDeflate ? 8 : 0;
    const { dosTime, dosDate } = toDosTimeDate(file.mtime);

    // Local file header (30 bytes + filename)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4); // Version needed to extract (2.0)
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(file.content.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // Extra field length

    localParts.push(localHeader, nameBuf, payload);

    // Central directory header (46 bytes + filename)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4); // Version made by
    centralHeader.writeUInt16LE(20, 6); // Version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 filename flag
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(file.content.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // Extra length
    centralHeader.writeUInt16LE(0, 32); // Comment length
    centralHeader.writeUInt16LE(0, 34); // Disk number
    centralHeader.writeUInt16LE(0, 36); // Internal attrs
    centralHeader.writeUInt32LE(0, 38); // External attrs
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralDirBuffer = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDirBuffer.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDirBuffer, eocd]);
}

function buildDefaultReadme(appTitle: string): string {
  return `# ${appTitle}

Hindi & Hinglish Digital Newsroom Studio with AI Viral Post Generation, Story-Matched 1080×1350 News Graphic Card Designer, Live Auto-News Feed, Auto-Post Scheduler, Facebook Page Graph API Direct Publishing, and Admin Control Center.

## Quick Start

1. Install dependencies:
   \`\`\`bash
   npm install
   \`\`\`
2. Copy \`.env.example\` to \`.env\` and add your \`GEMINI_API_KEY\` (and optional \`FACEBOOK_PAGE_ID\`, \`FACEBOOK_PAGE_ACCESS_TOKEN\`, \`ADMIN_PASSCODE\`):
   \`\`\`bash
   cp .env.example .env
   \`\`\`
3. Run development server (port 3000):
   \`\`\`bash
   npm run dev
   \`\`\`
4. Build for production:
   \`\`\`bash
   npm run build
   npm start
   \`\`\`

## Security Notes

- Keep \`.env\` and \`data/\` out of version control (already listed in \`.gitignore\`).
- Manage Facebook Page ID, Access Token, Auto-Post mode, and Studio defaults securely inside the **Admin Panel** tab.
`;
}

export function createGitHubSourceZip(
  rootDir: string,
  appTitle = "ViralNews Studio AI"
): { zipBuffer: Buffer; fileCount: number } {
  const safeRoot = path.resolve(rootDir);
  const collected: ZipInputFile[] = [];
  let totalRawBytes = 0;

  function walkDir(currentDir: string): void {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      if (collected.length >= MAX_FILES) return;
      if (entry.isSymbolicLink()) continue;

      const absPath = path.resolve(currentDir, entry.name);
      if (!absPath.startsWith(safeRoot + path.sep)) continue;

      const relPosix = path.relative(safeRoot, absPath).split(path.sep).join("/");

      if (entry.isDirectory()) {
        if (EXCLUDED_DIRS.has(entry.name)) continue;
        if (EXCLUDED_REL_PREFIXES.some((prefix) => `${relPosix}/`.startsWith(prefix))) continue;
        walkDir(absPath);
        continue;
      }

      if (!entry.isFile()) continue;
      if (isSensitiveOrExcludedFile(relPosix, entry.name)) continue;

      const stat = fs.statSync(absPath);
      if (stat.size > MAX_SINGLE_FILE_BYTES) continue;
      if (totalRawBytes + stat.size > MAX_TOTAL_RAW_BYTES) continue;

      const content = fs.readFileSync(absPath);
      totalRawBytes += content.length;
      collected.push({
        relPath: relPosix,
        content,
        mtime: stat.mtime,
      });
    }
  }

  walkDir(safeRoot);

  const hasReadme = collected.some((f) => f.relPath.toLowerCase() === "readme.md");
  if (!hasReadme) {
    collected.push({
      relPath: "README.md",
      content: Buffer.from(buildDefaultReadme(appTitle), "utf8"),
      mtime: new Date(),
    });
  }

  collected.sort((a, b) => a.relPath.localeCompare(b.relPath));

  return {
    zipBuffer: buildZipArchive(collected),
    fileCount: collected.length,
  };
}
