import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { deflateRawSync } from "node:zlib";

const browser = process.argv[2];
if (browser !== "chrome" && browser !== "firefox") {
  console.error("Usage: node extension/script/build.js <chrome|firefox>");
  process.exit(1);
}

const crc32Table = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let crc = i;
  for (let bit = 0; bit < 8; bit++) {
    crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }
  crc32Table[i] = crc >>> 0;
}

/**
 * バイト列の CRC-32 チェックサムを計算する。
 * @param {Uint8Array} buffer 計算対象のバイト列。
 * @returns {number} 符号なし 32 ビット整数。
 */
function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc = crc32Table[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Date を ZIP ヘッダー用の MS-DOS 日時形式へ変換する。
 * @param {Date} date 変換する日時。
 * @returns {{ time: number, date: number }} MS-DOS 形式の時刻と日付。
 */
function toDosDateTime(date) {
  const year = Math.max(date.getFullYear(), 1980);
  return {
    time:
      ((date.getHours() & 0x1f) << 11) |
      ((date.getMinutes() & 0x3f) << 5) |
      ((date.getSeconds() >> 1) & 0x1f),
    date:
      (((year - 1980) & 0x7f) << 9) |
      (((date.getMonth() + 1) & 0x0f) << 5) |
      (date.getDate() & 0x1f),
  };
}

/**
 * Node.js 標準モジュールのみで標準的な ZIP アーカイブを生成する。
 * @param {{ name: string, data: Buffer, mtime: Date }[]} entries 格納するファイル一覧。
 * @returns {Buffer} 生成した ZIP バイナリ。
 */
function createZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const { name, data, mtime } of entries) {
    const nameBytes = Buffer.from(name, "utf8");
    const checksum = crc32(data);
    const deflated = deflateRawSync(data);
    const useDeflate = deflated.length < data.length;
    const method = useDeflate ? 8 : 0;
    const body = useDeflate ? deflated : data;
    const dos = toDosDateTime(mtime);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dos.time, 10);
    localHeader.writeUInt16LE(dos.date, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(body.length, 18);
    localHeader.writeUInt32LE(data.length, 22);
    localHeader.writeUInt16LE(nameBytes.length, 26);
    localHeader.writeUInt16LE(0, 28);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(0x0314, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dos.time, 12);
    centralHeader.writeUInt16LE(dos.date, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(body.length, 20);
    centralHeader.writeUInt32LE(data.length, 24);
    centralHeader.writeUInt16LE(nameBytes.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE((0o100644 << 16) >>> 0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    localParts.push(localHeader, nameBytes, body);
    centralParts.push(centralHeader, nameBytes);
    offset += localHeader.length + nameBytes.length + body.length;
  }

  const centralDirectory = Buffer.concat(centralParts);
  const endRecord = Buffer.alloc(22);
  endRecord.writeUInt32LE(0x06054b50, 0);
  endRecord.writeUInt16LE(0, 4);
  endRecord.writeUInt16LE(0, 6);
  endRecord.writeUInt16LE(entries.length, 8);
  endRecord.writeUInt16LE(entries.length, 10);
  endRecord.writeUInt32LE(centralDirectory.length, 12);
  endRecord.writeUInt32LE(offset, 16);
  endRecord.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDirectory, endRecord]);
}

const root = new URL("../../", import.meta.url);
const manifestURL = new URL("extension/manifest.json", root);
const manifest = JSON.parse(await readFile(manifestURL, "utf8"));
const manifestStat = await stat(manifestURL);

let suffix = "zip";
if (browser === "firefox") {
  manifest.browser_specific_settings = {
    gecko: {
      id: "hsptvbbs_syntax_highlighting@natade.net",
      data_collection_permissions: { required: ["none"] },
    },
  };
  suffix = "xpi";
}

const extensionEntries = ["content.js", "mod.js", "mod.css", ...Object.values(manifest.icons)];
const rootEntries = ["src/highlight.js", "src/highlight.css", "src/tokenize.js", "LICENSE"];

/**
 * ファイルを読み込み、ZIP エントリー形式のオブジェクトを返す。
 * @param {string} name アーカイブ内のパス。
 * @param {URL} url 読み込み元のファイル URL。
 * @returns {Promise<{ name: string, data: Buffer, mtime: Date }>}
 */
async function readEntry(name, url) {
  const [data, info] = await Promise.all([readFile(url), stat(url)]);
  return { name, data, mtime: info.mtime };
}

const entries = [
  {
    name: "manifest.json",
    data: Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, "utf8"),
    mtime: manifestStat.mtime,
  },
  ...(await Promise.all([
    ...extensionEntries.map((entry) => readEntry(entry, new URL(`extension/${entry}`, root))),
    ...rootEntries.map((entry) => readEntry(entry, new URL(entry, root))),
  ])),
];

const distURL = new URL("extension/dist/", root);
const outputURL = new URL(`hsptv-bbs-${browser}.${suffix}`, distURL);
await mkdir(distURL, { recursive: true });
await writeFile(outputURL, createZip(entries));
console.log(fileURLToPath(outputURL));
