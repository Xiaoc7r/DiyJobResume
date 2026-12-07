import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Blob, Face } from "harfbuzzjs";
import subsetFont from "subset-font";
import { compress } from "woff2-encoder";

const root = fileURLToPath(new URL(".", import.meta.url));
const modules = join(root, "node_modules");
const cache = join(modules, ".cache", "diy-job-resume", "subsets-v1");
const frequencySource = join(modules, "@fontsource/noto-sans-sc/400.css");
const sources = [
  {
    path: join(modules, "@fontpkg/chill-duan-sans-vf/ChillDuanSansVF.ttf"),
    directory: "chill-duan",
    family: "Chill Text Sans",
    weight: "100 900",
    renameReservedName: true,
  },
  {
    path: join(modules, "@fontpkg/chill-g-sans/Chill G Sans.otf"),
    directory: "chill-g",
    family: "Chill G Sans",
    weight: "400",
  },
];

function checksum(bytes) {
  let value = 0;
  for (let offset = 0; offset < bytes.length; offset += 4) {
    const word =
      (bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3];
    value = (value + word) >>> 0;
  }
  return value;
}

function table(font, tag) {
  const count = font.readUInt16BE(4);
  for (let index = 0; index < count; index++) {
    const entry = 12 + index * 16;
    if (font.toString("ascii", entry, entry + 4) !== tag) continue;
    const start = font.readUInt32BE(entry + 8);
    const length = font.readUInt32BE(entry + 12);
    return { entry, bytes: font.subarray(start, start + length) };
  }
  throw new Error(`Missing OpenType table ${tag}`);
}

function renameDuan(font) {
  const { entry, bytes } = table(font, "name");
  const count = bytes.readUInt16BE(2);
  const storage = bytes.readUInt16BE(4);
  // Replace the reserved name in font-family identifiers and named instances.
  // Both strings have the same length, so record offsets remain unchanged.
  const preserve = new Set([0, 7, 8, 9, 10, 11, 12, 13, 14]);
  for (let index = 0; index < count; index++) {
    const record = 6 + index * 12;
    if (preserve.has(bytes.readUInt16BE(record + 6))) continue;
    const platform = bytes.readUInt16BE(record);
    const start = storage + bytes.readUInt16BE(record + 10);
    const length = bytes.readUInt16BE(record + 8);
    const text = bytes.subarray(start, start + length);
    const wide = platform === 0 || platform === 3;
    const decoded = wide
      ? Buffer.from(text).swap16().toString("utf16le")
      : text.toString("latin1");
    const updated = decoded.replace(/Duan/gi, "Text");
    if (updated === decoded) continue;
    const replacement = Buffer.from(updated, wide ? "utf16le" : "latin1");
    (wide ? replacement.swap16() : replacement).copy(text);
  }
  const { bytes: head } = table(font, "head");
  head.writeUInt32BE(0, 8);
  font.writeUInt32BE(checksum(bytes), entry + 4);
  head.writeUInt32BE((0xb1b0afba - checksum(font)) >>> 0, 8);
}

function frequencyGroups(css) {
  const groups = new Map();
  let group = 0;
  for (const [, list] of css.matchAll(/unicode-range:\s*([^;]+);/g)) {
    for (const [, start, end] of list.matchAll(
      /U\+([0-9a-f]+)(?:-([0-9a-f]+))?/gi,
    )) {
      const first = parseInt(start, 16);
      const last = parseInt(end || start, 16);
      for (let code = first; code <= last; code++) groups.set(code, group);
    }
    group++;
  }
  return groups;
}

function collectGroups(font, frequency) {
  const blob = new Blob(
    font.buffer.slice(font.byteOffset, font.byteOffset + font.byteLength),
  );
  const groups = new Map();
  for (const code of new Face(blob, 0).collectUnicodes()) {
    const id =
      code < 0x3000 ? "text" : (frequency.get(code) ?? `extra-${code >>> 9}`);
    const chars = groups.get(id) ?? [];
    chars.push(code);
    groups.set(id, chars);
  }
  return groups;
}

function ranges(codes) {
  const result = [];
  let start;
  let last;
  for (const code of [...codes, Infinity]) {
    if (code === last + 1) {
      last = code;
      continue;
    }
    if (start !== undefined) {
      result.push(
        start === last
          ? `U+${start.toString(16)}`
          : `U+${start.toString(16)}-${last.toString(16)}`,
      );
    }
    start = last = code;
  }
  return result.join(",");
}

async function publishFile(path, bytes) {
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, bytes);
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
}

async function current(path, inputTime) {
  return ((await stat(path).catch(() => undefined))?.mtimeMs ?? 0) >= inputTime;
}

export async function prepareWebFonts() {
  await mkdir(cache, { recursive: true });
  const groupTime = (await stat(frequencySource)).mtimeMs;
  let frequency;
  for (const {
    path,
    directory,
    family,
    weight,
    renameReservedName,
  } of sources) {
    const output = join(cache, directory);
    const css = join(output, "font.css");
    if (await current(css, Math.max(groupTime, (await stat(path)).mtimeMs)))
      continue;
    frequency ??= frequencyGroups(await readFile(frequencySource, "utf8"));
    const font = await readFile(path);
    if (renameReservedName) renameDuan(font);
    await mkdir(output, { recursive: true });
    const rules = [];
    for (const [id, codes] of collectGroups(font, frequency)) {
      const file = `${directory}-${id}.woff2`;
      const subset = await subsetFont(font, String.fromCodePoint(...codes), {
        targetFormat: "woff2",
      });
      await publishFile(join(output, file), subset);
      rules.push(
        `@font-face{font-family:"${family}";font-style:normal;font-weight:${weight};font-display:swap;src:url("./${file}") format("woff2");unicode-range:${ranges(codes)}}`,
      );
    }
    await publishFile(css, rules.join("\n"));
  }
  const douyin = join(root, "src/fonts/DouyinSansBold.ttf");
  const compressed = join(cache, "douyin.woff2");
  if (!(await current(compressed, (await stat(douyin)).mtimeMs))) {
    await publishFile(compressed, await compress(await readFile(douyin)));
  }
}
