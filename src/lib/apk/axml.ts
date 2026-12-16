import { BinaryReader, decodeUtf8, parseResStringPool } from "./binaryReader";
import type { ManifestComponent, ManifestMetadata } from "./types";

const RES_STRING_POOL_TYPE = 0x0001;
const RES_XML_TYPE = 0x0003;
const RES_XML_RESOURCE_MAP_TYPE = 0x0180;
const RES_XML_START_NAMESPACE_TYPE = 0x0100;
const RES_XML_END_NAMESPACE_TYPE = 0x0101;
const RES_XML_START_ELEMENT_TYPE = 0x0102;
const RES_XML_END_ELEMENT_TYPE = 0x0103;
const RES_XML_CDATA_TYPE = 0x0104;

const TYPE_NULL = 0x00;
const TYPE_REFERENCE = 0x01;
const TYPE_ATTRIBUTE = 0x02;
const TYPE_STRING = 0x03;
const TYPE_FLOAT = 0x04;
const TYPE_DIMENSION = 0x05;
const TYPE_FRACTION = 0x06;
const TYPE_INT_DEC = 0x10;
const TYPE_INT_HEX = 0x11;
const TYPE_INT_BOOLEAN = 0x12;
const TYPE_FIRST_COLOR_INT = 0x1c;
const TYPE_LAST_COLOR_INT = 0x1f;

const DIMENSION_UNITS = ["px", "dp", "sp", "pt", "in", "mm"];
const FRACTION_UNITS = ["%", "%p"];

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function decodeComplexFloat(raw: number): number {
  const mantissa = (raw >> 8) * (1 / 256);
  const radixShift = (raw >> 4) & 0x03;
  const multipliers = [1, 1 / 128, 1 / 32768, 1 / 8388608];
  return mantissa * (multipliers[radixShift] ?? 1);
}

function formatTypedValue(
  type: number,
  data: number,
  strings: string[],
  resolvedResources?: Record<string, string>,
): string {
  switch (type) {
    case TYPE_NULL:
      return data === 0 ? "" : "@empty";
    case TYPE_STRING:
      return strings[data] ?? "";
    case TYPE_REFERENCE: {
      const hex = `0x${(data >>> 0).toString(16).padStart(8, "0")}`;
      if (resolvedResources && resolvedResources[hex]) {
        return resolvedResources[hex];
      }
      return `@${hex}`;
    }
    case TYPE_ATTRIBUTE:
      return `?0x${(data >>> 0).toString(16).padStart(8, "0")}`;
    case TYPE_FLOAT: {
      const buf = new ArrayBuffer(4);
      const dv = new DataView(buf);
      dv.setUint32(0, data, true);
      return Number(dv.getFloat32(0, true).toPrecision(6)).toString();
    }
    case TYPE_DIMENSION: {
      const unit = DIMENSION_UNITS[data & 0x0f] ?? "px";
      return `${Number(decodeComplexFloat(data).toFixed(2))}${unit}`;
    }
    case TYPE_FRACTION: {
      const unit = FRACTION_UNITS[data & 0x0f] ?? "%";
      return `${Number((decodeComplexFloat(data) * 100).toFixed(2))}${unit}`;
    }
    case TYPE_INT_DEC:
      return (data | 0).toString(10);
    case TYPE_INT_HEX:
      return `0x${(data >>> 0).toString(16)}`;
    case TYPE_INT_BOOLEAN:
      return data !== 0 ? "true" : "false";
    default:
      if (type >= TYPE_FIRST_COLOR_INT && type <= TYPE_LAST_COLOR_INT) {
        return `#${(data >>> 0).toString(16).padStart(8, "0")}`;
      }
      return `0x${(data >>> 0).toString(16)}`;
  }
}

export function isBinaryXml(bytes: Uint8Array): boolean {
  if (bytes.length < 8) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return view.getUint16(0, true) === RES_XML_TYPE;
}

export function decodeBinaryXml(
  bytes: Uint8Array,
  resolvedResources?: Record<string, string>,
): string {
  if (!isBinaryXml(bytes)) {
    const text = decodeUtf8(bytes).trim();
    if (text.startsWith("<")) return text;
    return `<!-- Unable to parse binary XML (${bytes.length} bytes) -->`;
  }

  const reader = new BinaryReader(bytes);
  const fileHeaderSize = reader.u16(2);
  const totalSize = Math.min(bytes.length, reader.u32(4));

  let pos = fileHeaderSize;
  let strings: string[] = [];
  const nsPrefixMap = new Map<string, string>();
  const pendingNamespaces: Array<{ prefix: string; uri: string }> = [];
  const lines: string[] = ['<?xml version="1.0" encoding="utf-8"?>'];
  let depth = 0;

  while (pos + 8 <= totalSize) {
    const chunkType = reader.u16(pos);
    const headerSize = reader.u16(pos + 2);
    const chunkSize = reader.u32(pos + 4);
    if (chunkSize < 8 || pos + chunkSize > totalSize + 4) break;

    if (chunkType === RES_STRING_POOL_TYPE) {
      strings = parseResStringPool(bytes, pos);
    } else if (chunkType === RES_XML_RESOURCE_MAP_TYPE) {
      // Resource map IDs are optional for attribute name resolution since string pool contains names
    } else if (chunkType === RES_XML_START_NAMESPACE_TYPE) {
      const prefixIdx = reader.i32(pos + 16);
      const uriIdx = reader.i32(pos + 20);
      const prefix = prefixIdx >= 0 ? strings[prefixIdx] ?? "ns" : "ns";
      const uri = uriIdx >= 0 ? strings[uriIdx] ?? "" : "";
      if (uri) {
        nsPrefixMap.set(uri, prefix);
        pendingNamespaces.push({ prefix, uri });
      }
    } else if (chunkType === RES_XML_END_NAMESPACE_TYPE) {
      const uriIdx = reader.i32(pos + 20);
      const uri = uriIdx >= 0 ? strings[uriIdx] ?? "" : "";
      if (uri) nsPrefixMap.delete(uri);
    } else if (chunkType === RES_XML_START_ELEMENT_TYPE) {
      const nsIdx = reader.i32(pos + 16);
      const nameIdx = reader.i32(pos + 20);
      const attrStart = reader.u16(pos + 24);
      const attrSize = reader.u16(pos + 26);
      const attrCount = reader.u16(pos + 28);

      const elemName = nameIdx >= 0 ? strings[nameIdx] ?? "node" : "node";
      const elemNs = nsIdx >= 0 ? strings[nsIdx] : "";
      const elemPrefix = elemNs ? nsPrefixMap.get(elemNs) : undefined;
      const fullElemName = elemPrefix ? `${elemPrefix}:${elemName}` : elemName;

      const attrs: string[] = [];
      if (pendingNamespaces.length > 0) {
        for (const ns of pendingNamespaces) {
          attrs.push(`xmlns:${ns.prefix}="${escapeXml(ns.uri)}"`);
        }
        pendingNamespaces.length = 0;
      }

      const attrBase = pos + headerSize + attrStart - 20;
      const fallbackBase = pos + 36;
      const actualAttrBase = attrStart > 0 && attrBase >= pos + 16 ? fallbackBase : fallbackBase;

      for (let i = 0; i < attrCount; i++) {
        const aPos = actualAttrBase + i * (attrSize || 20);
        if (aPos + 20 > pos + chunkSize) break;
        const aNsIdx = reader.i32(aPos);
        const aNameIdx = reader.i32(aPos + 4);
        const aRawValIdx = reader.i32(aPos + 8);
        const aValueType = bytes[aPos + 15];
        const aData = reader.i32(aPos + 16);

        const aName = aNameIdx >= 0 ? strings[aNameIdx] ?? `attr_${i}` : `attr_${i}`;
        const aNs = aNsIdx >= 0 ? strings[aNsIdx] : "";
        const aPrefix = aNs ? nsPrefixMap.get(aNs) ?? "android" : undefined;
        const fullAttrName = aPrefix ? `${aPrefix}:${aName}` : aName;

        let formatted: string;
        if (aRawValIdx >= 0 && strings[aRawValIdx] !== undefined && aValueType === TYPE_STRING) {
          formatted = strings[aRawValIdx];
        } else if (aValueType === TYPE_STRING && aData >= 0) {
          formatted = strings[aData] ?? "";
        } else {
          formatted = formatTypedValue(aValueType, aData, strings, resolvedResources);
        }

        attrs.push(`${fullAttrName}="${escapeXml(formatted)}"`);
      }

      const indent = "  ".repeat(depth);
      if (attrs.length === 0) {
        lines.push(`${indent}<${fullElemName}>`);
      } else if (attrs.length <= 2) {
        lines.push(`${indent}<${fullElemName} ${attrs.join(" ")}>`);
      } else {
        lines.push(`${indent}<${fullElemName}`);
        for (let i = 0; i < attrs.length; i++) {
          const suffix = i === attrs.length - 1 ? ">" : "";
          lines.push(`${indent}    ${attrs[i]}${suffix}`);
        }
      }
      depth++;
    } else if (chunkType === RES_XML_END_ELEMENT_TYPE) {
      depth = Math.max(0, depth - 1);
      const nsIdx = reader.i32(pos + 16);
      const nameIdx = reader.i32(pos + 20);
      const elemName = nameIdx >= 0 ? strings[nameIdx] ?? "node" : "node";
      const elemNs = nsIdx >= 0 ? strings[nsIdx] : "";
      const elemPrefix = elemNs ? nsPrefixMap.get(elemNs) : undefined;
      const fullElemName = elemPrefix ? `${elemPrefix}:${elemName}` : elemName;
      lines.push(`${"  ".repeat(depth)}</${fullElemName}>`);
    } else if (chunkType === RES_XML_CDATA_TYPE) {
      const dataIdx = reader.i32(pos + 16);
      const text = dataIdx >= 0 ? strings[dataIdx] ?? "" : "";
      if (text.trim()) {
        lines.push(`${"  ".repeat(depth)}${escapeXml(text.trim())}`);
      }
    }

    pos += chunkSize;
  }

  return lines.join("\n");
}

function getAttr(tagBody: string, attrName: string): string | null {
  const escaped = attrName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(?:^|\\s)${escaped}="([^"]*)"`, "m");
  const match = tagBody.match(re);
  return match ? match[1] : null;
}

export function extractManifestMetadata(xml: string): ManifestMetadata {
  const manifestMatch = xml.match(/<manifest\b([\s\S]*?)>/);
  const manifestAttrs = manifestMatch ? manifestMatch[1] : "";

  const usesSdkMatch = xml.match(/<uses-sdk\b([\s\S]*?)>/);
  const usesSdkAttrs = usesSdkMatch ? usesSdkMatch[1] : "";

  const appMatch = xml.match(/<application\b([\s\S]*?)>/);
  const appAttrs = appMatch ? appMatch[1] : "";

  const packageName = getAttr(manifestAttrs, "package") ?? "unknown.package";
  const versionCode =
    getAttr(manifestAttrs, "android:versionCode") ??
    getAttr(manifestAttrs, "versionCode") ??
    "—";
  const versionName =
    getAttr(manifestAttrs, "android:versionName") ??
    getAttr(manifestAttrs, "versionName") ??
    "—";
  const compileSdkVersion =
    getAttr(manifestAttrs, "android:compileSdkVersion") ?? "—";

  const minSdkVersion =
    getAttr(usesSdkAttrs, "android:minSdkVersion") ??
    getAttr(manifestAttrs, "android:minSdkVersion") ??
    "—";
  const targetSdkVersion =
    getAttr(usesSdkAttrs, "android:targetSdkVersion") ??
    getAttr(manifestAttrs, "android:targetSdkVersion") ??
    "—";

  const appLabel =
    getAttr(appAttrs, "android:label") ?? packageName.split(".").pop() ?? "App";
  const debuggable = getAttr(appAttrs, "android:debuggable") === "true";
  const allowBackup = getAttr(appAttrs, "android:allowBackup") !== "false";
  const usesCleartextTraffic =
    getAttr(appAttrs, "android:usesCleartextTraffic") === "true";

  const permissions: string[] = [];
  for (const m of xml.matchAll(/<uses-permission(?:-sdk-23)?\b([\s\S]*?)>/g)) {
    const name = getAttr(m[1], "android:name");
    if (name && !permissions.includes(name)) permissions.push(name);
  }

  const features: string[] = [];
  for (const m of xml.matchAll(/<uses-feature\b([\s\S]*?)>/g)) {
    const name = getAttr(m[1], "android:name");
    if (name && !features.includes(name)) features.push(name);
  }

  const components: ManifestComponent[] = [];
  const componentTypes: Array<ManifestComponent["type"]> = [
    "activity",
    "service",
    "receiver",
    "provider",
  ];

  for (const compType of componentTypes) {
    const blockRegex = new RegExp(
      `<${compType}\\b([\\s\\S]*?)(?:>([\\s\\S]*?)<\\/${compType}>|\\/>)`,
      "g",
    );
    for (const m of xml.matchAll(blockRegex)) {
      const attrs = m[1];
      const inner = m[2] ?? "";
      const name = getAttr(attrs, "android:name") ?? "(unnamed)";
      const exported = getAttr(attrs, "android:exported");
      const permission = getAttr(attrs, "android:permission");

      const actions: string[] = [];
      for (const a of inner.matchAll(/<action\b([\s\S]*?)>/g)) {
        const val = getAttr(a[1], "android:name");
        if (val) actions.push(val);
      }
      const categories: string[] = [];
      for (const c of inner.matchAll(/<category\b([\s\S]*?)>/g)) {
        const val = getAttr(c[1], "android:name");
        if (val) categories.push(val);
      }
      const schemes: string[] = [];
      for (const d of inner.matchAll(/<data\b([\s\S]*?)>/g)) {
        const scheme = getAttr(d[1], "android:scheme");
        const host = getAttr(d[1], "android:host");
        if (scheme) schemes.push(host ? `${scheme}://${host}` : `${scheme}://`);
      }

      components.push({
        type: compType,
        name,
        exported,
        permission,
        actions,
        categories,
        schemes,
      });
    }
  }

  return {
    packageName,
    versionCode,
    versionName,
    minSdkVersion,
    targetSdkVersion,
    compileSdkVersion,
    appLabel,
    debuggable,
    allowBackup,
    usesCleartextTraffic,
    permissions,
    features,
    components,
    rawXml: xml,
  };
}
