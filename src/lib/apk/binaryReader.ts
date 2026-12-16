/**
 * Little-endian binary stream reader with MUTF-8, UTF-16LE, and LEB128 helpers
 * for Android Binary XML (AXML), resources.arsc, and Dalvik DEX formats.
 */
export class BinaryReader {
  readonly view: DataView;
  readonly bytes: Uint8Array;
  offset = 0;

  constructor(buffer: Uint8Array | ArrayBuffer, byteOffset = 0, byteLength?: number) {
    if (buffer instanceof Uint8Array) {
      this.bytes = buffer;
      this.view = new DataView(buffer.buffer, buffer.byteOffset + byteOffset, byteLength ?? buffer.byteLength - byteOffset);
    } else {
      this.bytes = new Uint8Array(buffer, byteOffset, byteLength);
      this.view = new DataView(buffer, byteOffset, byteLength);
    }
  }

  get length(): number {
    return this.view.byteLength;
  }

  seek(pos: number): void {
    this.offset = pos;
  }

  u8(pos = this.offset): number {
    const val = this.view.getUint8(pos);
    if (pos === this.offset) this.offset += 1;
    return val;
  }

  u16(pos = this.offset): number {
    const val = this.view.getUint16(pos, true);
    if (pos === this.offset) this.offset += 2;
    return val;
  }

  i16(pos = this.offset): number {
    const val = this.view.getInt16(pos, true);
    if (pos === this.offset) this.offset += 2;
    return val;
  }

  u32(pos = this.offset): number {
    const val = this.view.getUint32(pos, true);
    if (pos === this.offset) this.offset += 4;
    return val;
  }

  i32(pos = this.offset): number {
    const val = this.view.getInt32(pos, true);
    if (pos === this.offset) this.offset += 4;
    return val;
  }

  f32(pos = this.offset): number {
    const val = this.view.getFloat32(pos, true);
    if (pos === this.offset) this.offset += 4;
    return val;
  }

  readUleb128(): number {
    let result = 0;
    let shift = 0;
    while (this.offset < this.length) {
      const b = this.bytes[this.offset++];
      result |= (b & 0x7f) << shift;
      if ((b & 0x80) === 0) break;
      shift += 7;
    }
    return result >>> 0;
  }

  readSleb128(): number {
    let result = 0;
    let shift = 0;
    let b = 0;
    while (this.offset < this.length) {
      b = this.bytes[this.offset++];
      result |= (b & 0x7f) << shift;
      shift += 7;
      if ((b & 0x80) === 0) break;
    }
    if (shift < 32 && (b & 0x40) !== 0) {
      result |= -(1 << shift);
    }
    return result;
  }

  readAscii(length: number, pos = this.offset): string {
    let out = "";
    for (let i = 0; i < length && pos + i < this.length; i++) {
      out += String.fromCharCode(this.bytes[pos + i]);
    }
    if (pos === this.offset) this.offset += length;
    return out;
  }
}

const utf8Decoder = new TextDecoder("utf-8", { fatal: false });
const utf16Decoder = new TextDecoder("utf-16le", { fatal: false });

export function decodeUtf8(bytes: Uint8Array): string {
  return utf8Decoder.decode(bytes);
}

export function decodeUtf16Le(bytes: Uint8Array): string {
  return utf16Decoder.decode(bytes);
}

/**
 * Decode Android Modified UTF-8 (MUTF-8) null-terminated string at `start`.
 */
export function decodeMutf8(bytes: Uint8Array, start: number): string {
  const codeUnits: number[] = [];
  let i = start;
  while (i < bytes.length) {
    const a = bytes[i++];
    if (a === 0) break;
    if ((a & 0x80) === 0) {
      codeUnits.push(a);
    } else if ((a & 0xe0) === 0xc0) {
      const b = bytes[i++];
      if (b === 0) break;
      codeUnits.push(((a & 0x1f) << 6) | (b & 0x3f));
    } else if ((a & 0xf0) === 0xe0) {
      const b = bytes[i++];
      const c = bytes[i++];
      if (b === 0 || c === 0) break;
      codeUnits.push(((a & 0x0f) << 12) | ((b & 0x3f) << 6) | (c & 0x3f));
    } else {
      codeUnits.push(0xfffd);
    }
  }
  // Avoid stack overflow on large strings
  if (codeUnits.length <= 4096) {
    return String.fromCharCode(...codeUnits);
  }
  let out = "";
  for (let j = 0; j < codeUnits.length; j += 4096) {
    out += String.fromCharCode(...codeUnits.slice(j, j + 4096));
  }
  return out;
}

export function parseResStringPool(
  bytes: Uint8Array,
  chunkStart: number,
): string[] {
  const reader = new BinaryReader(bytes);
  const headerSize = reader.u16(chunkStart + 2);
  const chunkSize = reader.u32(chunkStart + 4);
  const stringCount = reader.u32(chunkStart + 8);
  const flags = reader.u32(chunkStart + 16);
  const stringsStart = reader.u32(chunkStart + 20);

  const isUtf8 = (flags & 0x00000100) !== 0;
  const offsetsBase = chunkStart + headerSize;
  const dataBase = chunkStart + stringsStart;
  const chunkEnd = Math.min(bytes.length, chunkStart + chunkSize);

  const strings: string[] = new Array(stringCount);
  for (let i = 0; i < stringCount; i++) {
    const strOffset = reader.u32(offsetsBase + i * 4);
    let pos = dataBase + strOffset;
    if (pos >= chunkEnd) {
      strings[i] = "";
      continue;
    }

    if (isUtf8) {
      // UTF-16 length (1 or 2 bytes)
      const u16Len = bytes[pos++];
      if ((u16Len & 0x80) !== 0) pos++;
      // UTF-8 byte length (1 or 2 bytes)
      let byteLen = bytes[pos++];
      if ((byteLen & 0x80) !== 0) {
        byteLen = ((byteLen & 0x7f) << 8) | bytes[pos++];
      }
      const end = Math.min(chunkEnd, pos + byteLen);
      strings[i] = decodeUtf8(bytes.subarray(pos, end));
    } else {
      let charLen = reader.u16(pos);
      pos += 2;
      if ((charLen & 0x8000) !== 0) {
        charLen = ((charLen & 0x7fff) << 16) | reader.u16(pos);
        pos += 2;
      }
      const end = Math.min(chunkEnd, pos + charLen * 2);
      strings[i] = decodeUtf16Le(bytes.subarray(pos, end));
    }
  }
  return strings;
}
