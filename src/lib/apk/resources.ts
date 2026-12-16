import { BinaryReader, decodeUtf16Le, parseResStringPool } from "./binaryReader";
import type { ResourceTableSummary } from "./types";

const RES_STRING_POOL_TYPE = 0x0001;
const RES_TABLE_TYPE = 0x0002;
const RES_TABLE_PACKAGE_TYPE = 0x0200;
const RES_TABLE_TYPE_TYPE = 0x0201;
const RES_TABLE_TYPE_SPEC_TYPE = 0x0202;

export function parseResourcesArsc(bytes: Uint8Array): ResourceTableSummary | null {
  if (bytes.length < 12) return null;
  const reader = new BinaryReader(bytes);
  const rootType = reader.u16(0);
  if (rootType !== RES_TABLE_TYPE) return null;

  const headerSize = reader.u16(2);
  const totalSize = Math.min(bytes.length, reader.u32(4));
  const packageCount = reader.u32(8);

  let pos = headerSize;
  let globalStrings: string[] = [];
  const packages: Array<{ id: number; name: string }> = [];
  const resolvedValues: Record<string, string> = {};

  while (pos + 8 <= totalSize) {
    const chunkType = reader.u16(pos);
    const chunkHeaderSize = reader.u16(pos + 2);
    const chunkSize = reader.u32(pos + 4);
    if (chunkSize < 8 || pos + chunkSize > totalSize + 4) break;

    if (chunkType === RES_STRING_POOL_TYPE && globalStrings.length === 0) {
      globalStrings = parseResStringPool(bytes, pos);
    } else if (chunkType === RES_TABLE_PACKAGE_TYPE) {
      const pkgId = reader.u32(pos + 8);
      const rawName = bytes.subarray(pos + 12, pos + 12 + 256);
      const pkgName = decodeUtf16Le(rawName).replace(/\0.*$/, "");
      packages.push({ id: pkgId, name: pkgName });

      // Scan subchunks inside package for type pools and basic resource entries
      let subPos = pos + chunkHeaderSize;
      const pkgEnd = Math.min(totalSize, pos + chunkSize);
      let typeStrings: string[] = [];
      let keyStrings: string[] = [];

      while (subPos + 8 <= pkgEnd) {
        const subType = reader.u16(subPos);
        const subSize = reader.u32(subPos + 4);
        if (subSize < 8 || subPos + subSize > pkgEnd + 4) break;

        if (subType === RES_STRING_POOL_TYPE) {
          if (typeStrings.length === 0) {
            typeStrings = parseResStringPool(bytes, subPos);
          } else if (keyStrings.length === 0) {
            keyStrings = parseResStringPool(bytes, subPos);
          }
        } else if (subType === RES_TABLE_TYPE_SPEC_TYPE) {
          // Type spec metadata
        } else if (subType === RES_TABLE_TYPE_TYPE) {
          const typeId = bytes[subPos + 8];
          const entryCount = reader.u32(subPos + 12);
          const entriesStart = reader.u32(subPos + 16);
          const subHeaderSize = reader.u16(subPos + 2);
          const typeName = typeStrings[typeId - 1] ?? `type${typeId}`;
          const offsetsStart = subPos + subHeaderSize;
          const entriesBase = subPos + entriesStart;

          const limit = Math.min(entryCount, 400);
          for (let e = 0; e < limit; e++) {
            if (offsetsStart + e * 4 + 4 > subPos + subSize) break;
            const entryOffset = reader.u32(offsetsStart + e * 4);
            if (entryOffset === 0xffffffff) continue;
            const entryPos = entriesBase + entryOffset;
            if (entryPos + 8 > subPos + subSize) continue;

            const keyIdx = reader.u32(entryPos + 4);
            const keyName = keyStrings[keyIdx] ?? `entry_${e}`;
            const resId = ((pkgId & 0xff) << 24) | ((typeId & 0xff) << 16) | (e & 0xffff);
            const hexId = `0x${(resId >>> 0).toString(16).padStart(8, "0")}`;
            if (!resolvedValues[hexId]) {
              resolvedValues[hexId] = `@${typeName}/${keyName}`;
            }
          }
        }

        subPos += subSize;
      }
    }

    pos += chunkSize;
  }

  return {
    packageCount,
    packages,
    stringPoolCount: globalStrings.length,
    sampleStrings: globalStrings.filter((s) => s.length > 0 && s.length < 180).slice(0, 120),
    resolvedValues,
  };
}
