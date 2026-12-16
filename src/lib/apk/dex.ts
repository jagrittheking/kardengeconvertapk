import { BinaryReader, decodeMutf8 } from "./binaryReader";
import type {
  DexClassInfo,
  DexFieldInfo,
  DexFileSummary,
  DexMethodInfo,
} from "./types";

const ACCESS_FLAGS: Array<[number, string]> = [
  [0x0001, "public"],
  [0x0002, "private"],
  [0x0004, "protected"],
  [0x0008, "static"],
  [0x0010, "final"],
  [0x0020, "synchronized"],
  [0x0040, "volatile"],
  [0x0080, "transient"],
  [0x0100, "native"],
  [0x0200, "interface"],
  [0x0400, "abstract"],
  [0x0800, "strictfp"],
  [0x1000, "synthetic"],
  [0x2000, "annotation"],
  [0x4000, "enum"],
];

function decodeAccessFlags(flags: number, forClass = false): string[] {
  const result: string[] = [];
  for (const [bit, label] of ACCESS_FLAGS) {
    if ((flags & bit) !== 0) {
      if (forClass && label === "synchronized") continue;
      result.push(label);
    }
  }
  return result;
}

export function descriptorToJavaType(desc: string): string {
  if (!desc) return "void";
  let arrayDim = 0;
  let idx = 0;
  while (desc[idx] === "[") {
    arrayDim++;
    idx++;
  }
  const suffix = "[]".repeat(arrayDim);
  const base = desc.slice(idx);
  const primitives: Record<string, string> = {
    V: "void",
    Z: "boolean",
    B: "byte",
    S: "short",
    C: "char",
    I: "int",
    J: "long",
    F: "float",
    D: "double",
  };
  if (primitives[base]) {
    return `${primitives[base]}${suffix}`;
  }
  if (base.startsWith("L") && base.endsWith(";")) {
    return `${base.slice(1, -1).replace(/\//g, ".")}${suffix}`;
  }
  return `${desc}${suffix}`;
}

function shortTypeName(javaType: string): string {
  const parts = javaType.split(".");
  return parts[parts.length - 1] || javaType;
}

// Dalvik opcode table: [mnemonic, format_width_in_16bit_units, kind]
const DALVIK_OPCODES: Record<number, [string, number, string]> = {
  0x00: ["nop", 1, "10x"],
  0x01: ["move", 1, "12x"],
  0x02: ["move/from16", 2, "22x"],
  0x03: ["move/16", 3, "32x"],
  0x04: ["move-wide", 1, "12x"],
  0x07: ["move-object", 1, "12x"],
  0x08: ["move-object/from16", 2, "22x"],
  0x0a: ["move-result", 1, "11x"],
  0x0b: ["move-result-wide", 1, "11x"],
  0x0c: ["move-result-object", 1, "11x"],
  0x0d: ["move-exception", 1, "11x"],
  0x0e: ["return-void", 1, "10x"],
  0x0f: ["return", 1, "11x"],
  0x10: ["return-wide", 1, "11x"],
  0x11: ["return-object", 1, "11x"],
  0x12: ["const/4", 1, "11n"],
  0x13: ["const/16", 2, "21s"],
  0x14: ["const", 3, "31i"],
  0x15: ["const/high16", 2, "21h"],
  0x16: ["const-wide/16", 2, "21s"],
  0x17: ["const-wide/32", 3, "31i"],
  0x18: ["const-wide", 5, "51l"],
  0x19: ["const-wide/high16", 2, "21h"],
  0x1a: ["const-string", 2, "21c_str"],
  0x1b: ["const-string/jumbo", 3, "31c_str"],
  0x1c: ["const-class", 2, "21c_type"],
  0x1d: ["monitor-enter", 1, "11x"],
  0x1e: ["monitor-exit", 1, "11x"],
  0x1f: ["check-cast", 2, "21c_type"],
  0x20: ["instance-of", 2, "22c_type"],
  0x21: ["array-length", 1, "12x"],
  0x22: ["new-instance", 2, "21c_type"],
  0x23: ["new-array", 2, "22c_type"],
  0x24: ["filled-new-array", 3, "35c"],
  0x26: ["fill-array-data", 3, "31t"],
  0x27: ["throw", 1, "11x"],
  0x28: ["goto", 1, "10t"],
  0x29: ["goto/16", 2, "20t"],
  0x2a: ["goto/32", 3, "30t"],
  0x32: ["if-eq", 2, "22t"],
  0x33: ["if-ne", 2, "22t"],
  0x34: ["if-lt", 2, "22t"],
  0x35: ["if-ge", 2, "22t"],
  0x36: ["if-gt", 2, "22t"],
  0x37: ["if-le", 2, "22t"],
  0x38: ["if-eqz", 2, "21t"],
  0x39: ["if-nez", 2, "21t"],
  0x3a: ["if-ltz", 2, "21t"],
  0x3b: ["if-gez", 2, "21t"],
  0x3c: ["if-gtz", 2, "21t"],
  0x3d: ["if-lez", 2, "21t"],
  0x44: ["aget", 2, "23x"],
  0x46: ["aget-object", 2, "23x"],
  0x4b: ["aput", 2, "23x"],
  0x4d: ["aput-object", 2, "23x"],
  0x52: ["iget", 2, "22c_fld"],
  0x54: ["iget-object", 2, "22c_fld"],
  0x55: ["iget-boolean", 2, "22c_fld"],
  0x59: ["iput", 2, "22c_fld"],
  0x5b: ["iput-object", 2, "22c_fld"],
  0x5c: ["iput-boolean", 2, "22c_fld"],
  0x60: ["sget", 2, "21c_fld"],
  0x62: ["sget-object", 2, "21c_fld"],
  0x63: ["sget-boolean", 2, "21c_fld"],
  0x67: ["sput", 2, "21c_fld"],
  0x69: ["sput-object", 2, "21c_fld"],
  0x6e: ["invoke-virtual", 3, "35c_meth"],
  0x6f: ["invoke-super", 3, "35c_meth"],
  0x70: ["invoke-direct", 3, "35c_meth"],
  0x71: ["invoke-static", 3, "35c_meth"],
  0x72: ["invoke-interface", 3, "35c_meth"],
  0x74: ["invoke-virtual/range", 3, "3rc_meth"],
  0x75: ["invoke-super/range", 3, "3rc_meth"],
  0x76: ["invoke-direct/range", 3, "3rc_meth"],
  0x77: ["invoke-static/range", 3, "3rc_meth"],
  0x78: ["invoke-interface/range", 3, "3rc_meth"],
  0x90: ["add-int", 2, "23x"],
  0x91: ["sub-int", 2, "23x"],
  0x92: ["mul-int", 2, "23x"],
  0x93: ["div-int", 2, "23x"],
  0xb0: ["add-int/2addr", 1, "12x"],
  0xb1: ["sub-int/2addr", 1, "12x"],
  0xd0: ["add-int/lit16", 2, "22s"],
  0xd8: ["add-int/lit8", 2, "22b"],
};

interface ResolvedRefs {
  strings: string[];
  typeDesc: (idx: number) => string;
  fieldSig: (idx: number) => string;
  methodSig: (idx: number) => { owner: string; name: string; ret: string; params: string[] };
}

function disassembleDalvikCode(
  insns: Uint16Array,
  refs: ResolvedRefs,
): { smaliLines: string[]; javaStatements: string[] } {
  const smaliLines: string[] = [];
  const javaStatements: string[] = [];
  const regVars = new Map<number, string>();
  let lastInvokeResult = "";
  let pc = 0;

  while (pc < insns.length && smaliLines.length < 180) {
    const unit0 = insns[pc];
    const opcode = unit0 & 0xff;
    const info = DALVIK_OPCODES[opcode];

    if (!info) {
      // Handle payload pseudo-instructions safely
      if (unit0 === 0x0100 && pc + 1 < insns.length) {
        const size = insns[pc + 1];
        pc += 2 + size * 2 + 2;
        continue;
      }
      if (unit0 === 0x0200 && pc + 1 < insns.length) {
        const size = insns[pc + 1];
        pc += 2 + size * 4;
        continue;
      }
      if (unit0 === 0x0300 && pc + 3 < insns.length) {
        const elemWidth = insns[pc + 1];
        const count = insns[pc + 2] | (insns[pc + 3] << 16);
        pc += 4 + Math.ceil((count * elemWidth) / 2);
        continue;
      }
      smaliLines.push(`    .line_op 0x${opcode.toString(16).padStart(2, "0")}`);
      pc += 1;
      continue;
    }

    const [mnemonic, width, kind] = info;
    const vA = (unit0 >> 8) & 0xff;

    if (kind === "10x") {
      smaliLines.push(`    ${mnemonic}`);
      if (opcode === 0x0e) {
        javaStatements.push("return;");
      }
    } else if (kind === "11x") {
      smaliLines.push(`    ${mnemonic} v${vA}`);
      if (opcode >= 0x0a && opcode <= 0x0c && lastInvokeResult) {
        regVars.set(vA, lastInvokeResult);
        lastInvokeResult = "";
      } else if (opcode >= 0x0f && opcode <= 0x11) {
        const val = regVars.get(vA) ?? `v${vA}`;
        javaStatements.push(`return ${val};`);
      } else if (opcode === 0x27) {
        javaStatements.push(`throw ${regVars.get(vA) ?? `v${vA}`};`);
      }
    } else if (kind === "11n") {
      const reg = unit0 & 0x0f00 ? (unit0 >> 8) & 0x0f : 0;
      let lit = (unit0 >> 12) & 0x0f;
      if (lit >= 8) lit -= 16;
      smaliLines.push(`    ${mnemonic} v${reg}, 0x${(lit >>> 0).toString(16)}`);
      regVars.set(reg, String(lit));
    } else if (kind === "21s" && pc + 1 < insns.length) {
      const lit = (insns[pc + 1] << 16) >> 16;
      smaliLines.push(`    ${mnemonic} v${vA}, ${lit}`);
      regVars.set(vA, String(lit));
    } else if (kind === "21c_str" && pc + 1 < insns.length) {
      const strIdx = insns[pc + 1];
      const strVal = (refs.strings[strIdx] ?? "").replace(/"/g, '\\"');
      smaliLines.push(`    ${mnemonic} v${vA}, "${strVal}"`);
      regVars.set(vA, `"${strVal}"`);
    } else if (kind === "21c_type" && pc + 1 < insns.length) {
      const typeIdx = insns[pc + 1];
      const desc = refs.typeDesc(typeIdx);
      const jType = shortTypeName(descriptorToJavaType(desc));
      smaliLines.push(`    ${mnemonic} v${vA}, ${desc}`);
      if (opcode === 0x22) {
        regVars.set(vA, `new ${jType}()`);
      } else if (opcode === 0x1c) {
        regVars.set(vA, `${jType}.class`);
      }
    } else if (kind === "21c_fld" && pc + 1 < insns.length) {
      const fldIdx = insns[pc + 1];
      const fld = refs.fieldSig(fldIdx);
      smaliLines.push(`    ${mnemonic} v${vA}, ${fld}`);
      if (opcode >= 0x60 && opcode <= 0x66) {
        regVars.set(vA, fld.split("->")[1]?.split(":")[0] ?? fld);
      } else if (opcode >= 0x67 && opcode <= 0x6d) {
        const fldName = fld.split("->")[1]?.split(":")[0] ?? fld;
        javaStatements.push(`${fldName} = ${regVars.get(vA) ?? `v${vA}`};`);
      }
    } else if (kind === "22c_fld" && pc + 1 < insns.length) {
      const rA = (unit0 >> 8) & 0x0f;
      const rB = (unit0 >> 12) & 0x0f;
      const fld = refs.fieldSig(insns[pc + 1]);
      smaliLines.push(`    ${mnemonic} v${rA}, v${rB}, ${fld}`);
      const fldName = fld.split("->")[1]?.split(":")[0] ?? fld;
      if (opcode >= 0x52 && opcode <= 0x58) {
        regVars.set(rA, `this.${fldName}`);
      } else {
        javaStatements.push(`this.${fldName} = ${regVars.get(rA) ?? `v${rA}`};`);
      }
    } else if ((kind === "35c_meth" || kind === "3rc_meth") && pc + 2 < insns.length) {
      const methIdx = insns[pc + 1];
      const meth = refs.methodSig(methIdx);
      const ownerSimple = shortTypeName(descriptorToJavaType(meth.owner));
      const argsList: string[] = [];

      if (kind === "35c_meth") {
        const regCount = (unit0 >> 12) & 0x0f;
        const regsWord = insns[pc + 2];
        const regs = [
          regsWord & 0xf,
          (regsWord >> 4) & 0xf,
          (regsWord >> 8) & 0xf,
          (regsWord >> 12) & 0xf,
          (unit0 >> 8) & 0xf,
        ].slice(0, regCount);
        smaliLines.push(
          `    ${mnemonic} {${regs.map((r) => `v${r}`).join(", ")}}, ${meth.owner}->${meth.name}(${meth.params.join("")})${meth.ret}`,
        );
        const startArg = opcode === 0x71 ? 0 : 1; // static has no receiver
        for (let a = startArg; a < regs.length; a++) {
          argsList.push(regVars.get(regs[a]) ?? `v${regs[a]}`);
        }
        const receiver =
          opcode === 0x71 ? ownerSimple : regVars.get(regs[0]) ?? "this";
        const callExpr =
          meth.name === "<init>"
            ? `${ownerSimple === "Object" ? "super" : `new ${ownerSimple}`}(${argsList.join(", ")})`
            : `${receiver}.${meth.name}(${argsList.join(", ")})`;
        if (meth.ret === "V") {
          javaStatements.push(`${callExpr};`);
        } else {
          lastInvokeResult = callExpr;
        }
      } else {
        const regCount = vA;
        const firstReg = insns[pc + 2];
        smaliLines.push(
          `    ${mnemonic} {v${firstReg} .. v${firstReg + Math.max(0, regCount - 1)}}, ${meth.owner}->${meth.name}(${meth.params.join("")})${meth.ret}`,
        );
        javaStatements.push(`${ownerSimple}.${meth.name}(...);`);
      }
    } else {
      smaliLines.push(`    ${mnemonic} v${vA}`);
    }

    pc += width;
  }

  if (javaStatements.length === 0) {
    javaStatements.push("// Empty or synthetic Dalvik method body");
  }

  return { smaliLines, javaStatements };
}

export function parseDexFile(fileName: string, bytes: Uint8Array): DexFileSummary {
  const reader = new BinaryReader(bytes);
  const magic = reader.readAscii(8, 0);
  const version = magic.startsWith("dex\n") ? magic.slice(4, 7) : "035";

  const checksum = `0x${reader.u32(8).toString(16).padStart(8, "0")}`;
  const sigBytes = bytes.subarray(12, 32);
  const signatureHex = Array.from(sigBytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  const fileSize = reader.u32(32);

  const stringIdsSize = reader.u32(56);
  const stringIdsOff = reader.u32(60);
  const typeIdsSize = reader.u32(64);
  const typeIdsOff = reader.u32(68);
  const protoIdsSize = reader.u32(72);
  const protoIdsOff = reader.u32(76);
  const fieldIdsSize = reader.u32(80);
  const fieldIdsOff = reader.u32(84);
  const methodIdsSize = reader.u32(88);
  const methodIdsOff = reader.u32(92);
  const classDefsSize = reader.u32(96);
  const classDefsOff = reader.u32(100);

  // Decode strings
  const strings: string[] = new Array(stringIdsSize);
  const urlsSet = new Set<string>();
  for (let i = 0; i < stringIdsSize; i++) {
    const strDataOff = reader.u32(stringIdsOff + i * 4);
    reader.seek(strDataOff);
    reader.readUleb128(); // utf16_size
    const decoded = decodeMutf8(bytes, reader.offset);
    strings[i] = decoded;
    if (/^https?:\/\/[a-zA-Z0-9.-]+/i.test(decoded) && urlsSet.size < 200) {
      urlsSet.add(decoded);
    }
  }

  const typeDesc = (idx: number): string => {
    if (idx < 0 || idx >= typeIdsSize) return "Ljava/lang/Object;";
    const strIdx = reader.u32(typeIdsOff + idx * 4);
    return strings[strIdx] ?? "Ljava/lang/Object;";
  };

  const fieldSig = (idx: number): string => {
    if (idx < 0 || idx >= fieldIdsSize) return "unknown->field:Ljava/lang/Object;";
    const base = fieldIdsOff + idx * 8;
    const cls = typeDesc(reader.u16(base));
    const typ = typeDesc(reader.u16(base + 2));
    const name = strings[reader.u32(base + 4)] ?? "field";
    return `${cls}->${name}:${typ}`;
  };

  const methodSig = (idx: number) => {
    if (idx < 0 || idx >= methodIdsSize) {
      return { owner: "Ljava/lang/Object;", name: "method", ret: "V", params: [] as string[] };
    }
    const base = methodIdsOff + idx * 8;
    const owner = typeDesc(reader.u16(base));
    const protoIdx = reader.u16(base + 2);
    const name = strings[reader.u32(base + 4)] ?? "method";

    let ret = "V";
    const params: string[] = [];
    if (protoIdx < protoIdsSize) {
      const pBase = protoIdsOff + protoIdx * 12;
      ret = typeDesc(reader.u32(pBase + 4));
      const paramsOff = reader.u32(pBase + 8);
      if (paramsOff > 0 && paramsOff + 4 <= bytes.length) {
        const pCount = reader.u32(paramsOff);
        for (let p = 0; p < Math.min(pCount, 24); p++) {
          params.push(typeDesc(reader.u16(paramsOff + 4 + p * 2)));
        }
      }
    }
    return { owner, name, ret, params };
  };

  const refs: ResolvedRefs = { strings, typeDesc, fieldSig, methodSig };

  // Decode classes (prioritize app packages, cap full disassembly at 1200 classes for snappy UI)
  const maxDisassemble = Math.min(classDefsSize, 1200);
  const classes: DexClassInfo[] = [];

  for (let c = 0; c < maxDisassemble; c++) {
    const cBase = classDefsOff + c * 32;
    const classIdx = reader.u32(cBase);
    const accessFlagsNum = reader.u32(cBase + 4);
    const superClassIdx = reader.u32(cBase + 8);
    const interfacesOff = reader.u32(cBase + 12);
    const sourceFileIdx = reader.u32(cBase + 16);
    const classDataOff = reader.u32(cBase + 24);

    const descriptor = typeDesc(classIdx);
    const javaName = descriptorToJavaType(descriptor);
    const lastDot = javaName.lastIndexOf(".");
    const packageName = lastDot >= 0 ? javaName.slice(0, lastDot) : "";
    const simpleName = lastDot >= 0 ? javaName.slice(lastDot + 1) : javaName;
    const superClass =
      superClassIdx === 0xffffffff ? "java.lang.Object" : descriptorToJavaType(typeDesc(superClassIdx));
    const sourceFile = sourceFileIdx === 0xffffffff ? null : strings[sourceFileIdx] ?? null;
    const accessFlags = decodeAccessFlags(accessFlagsNum, true);

    const interfaces: string[] = [];
    if (interfacesOff > 0 && interfacesOff + 4 <= bytes.length) {
      const iCount = reader.u32(interfacesOff);
      for (let i = 0; i < Math.min(iCount, 20); i++) {
        interfaces.push(descriptorToJavaType(typeDesc(reader.u16(interfacesOff + 4 + i * 2))));
      }
    }

    const fields: DexFieldInfo[] = [];
    const methods: DexMethodInfo[] = [];
    const smaliLines: string[] = [
      `.class ${accessFlags.join(" ")} ${descriptor}`.replace(/\s+/g, " "),
      `.super ${superClassIdx === 0xffffffff ? "Ljava/lang/Object;" : typeDesc(superClassIdx)}`,
    ];
    if (sourceFile) smaliLines.push(`.source "${sourceFile}"`);
    smaliLines.push("");

    const javaLines: string[] = [];
    if (packageName) javaLines.push(`package ${packageName};`, "");
    const classKind = accessFlags.includes("interface")
      ? "interface"
      : accessFlags.includes("enum")
        ? "enum"
        : "class";
    const modifierFlags = accessFlags.filter((f) => f !== "interface" && f !== "enum");
    const extendsClause =
      superClass !== "java.lang.Object" && classKind === "class"
        ? ` extends ${shortTypeName(superClass)}`
        : "";
    const implClause =
      interfaces.length > 0
        ? ` implements ${interfaces.map(shortTypeName).join(", ")}`
        : "";
    javaLines.push(
      `${modifierFlags.length ? `${modifierFlags.join(" ")} ` : ""}${classKind} ${simpleName}${extendsClause}${implClause} {`,
    );

    if (classDataOff > 0 && classDataOff < bytes.length) {
      reader.seek(classDataOff);
      const staticFieldsSize = reader.readUleb128();
      const instanceFieldsSize = reader.readUleb128();
      const directMethodsSize = reader.readUleb128();
      const virtualMethodsSize = reader.readUleb128();

      const readFields = (count: number, isStatic: boolean) => {
        let fieldIdx = 0;
        for (let i = 0; i < count; i++) {
          fieldIdx += reader.readUleb128();
          const fFlags = decodeAccessFlags(reader.readUleb128());
          const sig = fieldSig(fieldIdx);
          const [, rest] = sig.split("->");
          const [fName, fDesc] = (rest ?? "field:Ljava/lang/Object;").split(":");
          const jType = descriptorToJavaType(fDesc ?? "Ljava/lang/Object;");
          fields.push({ name: fName, type: jType, accessFlags: fFlags, isStatic });
          smaliLines.push(`.field ${fFlags.join(" ")} ${fName}:${fDesc}`);
          javaLines.push(
            `    ${fFlags.length ? `${fFlags.join(" ")} ` : ""}${shortTypeName(jType)} ${fName};`,
          );
        }
      };

      readFields(staticFieldsSize, true);
      readFields(instanceFieldsSize, false);
      if (fields.length > 0) {
        smaliLines.push("");
        javaLines.push("");
      }

      const readMethods = (count: number) => {
        let methodIdx = 0;
        for (let i = 0; i < count; i++) {
          methodIdx += reader.readUleb128();
          const mFlagsNum = reader.readUleb128();
          const codeOff = reader.readUleb128();
          const mFlags = decodeAccessFlags(mFlagsNum);
          const sig = methodSig(methodIdx);
          const retJava = descriptorToJavaType(sig.ret);
          const paramsJava = sig.params.map(descriptorToJavaType);

          let instructionCount = 0;
          let smaliBody: string[] = [];
          let javaBody: string[] = [];

          if (codeOff > 0 && codeOff + 16 <= bytes.length) {
            const insnsSize = reader.u32(codeOff + 12);
            instructionCount = insnsSize;
            const insnsStart = codeOff + 16;
            const safeSize = Math.min(insnsSize, Math.floor((bytes.length - insnsStart) / 2), 1024);
            const insns = new Uint16Array(safeSize);
            for (let k = 0; k < safeSize; k++) {
              insns[k] = reader.u16(insnsStart + k * 2);
            }
            const dis = disassembleDalvikCode(insns, refs);
            smaliBody = dis.smaliLines;
            javaBody = dis.javaStatements;
          }

          methods.push({
            name: sig.name,
            returnType: retJava,
            params: paramsJava,
            accessFlags: mFlags,
            instructionCount,
            instructions: smaliBody,
          });

          smaliLines.push(
            `.method ${mFlags.join(" ")} ${sig.name}(${sig.params.join("")})${sig.ret}`.replace(
              /\s+/g,
              " ",
            ),
          );
          if (instructionCount > 0) {
            smaliLines.push(`    .registers_insns ${instructionCount}`);
            smaliLines.push(...smaliBody);
          }
          smaliLines.push(".end method", "");

          const paramSig = paramsJava
            .map((p, idx) => `${shortTypeName(p)} arg${idx}`)
            .join(", ");
          const methodHeader =
            sig.name === "<init>"
              ? `    ${mFlags.length ? `${mFlags.join(" ")} ` : ""}${simpleName}(${paramSig})`
              : sig.name === "<clinit>"
                ? "    static"
                : `    ${mFlags.length ? `${mFlags.join(" ")} ` : ""}${shortTypeName(retJava)} ${sig.name}(${paramSig})`;

          if (codeOff === 0) {
            javaLines.push(`${methodHeader};`, "");
          } else {
            javaLines.push(`${methodHeader} {`);
            for (const stmt of javaBody.slice(0, 60)) {
              javaLines.push(`        ${stmt}`);
            }
            javaLines.push("    }", "");
          }
        }
      };

      readMethods(directMethodsSize);
      readMethods(virtualMethodsSize);
    }

    javaLines.push("}");

    classes.push({
      descriptor,
      javaName,
      packageName,
      simpleName,
      superClass,
      interfaces,
      sourceFile,
      accessFlags,
      fields,
      methods,
      javaCode: javaLines.join("\n"),
      smaliCode: smaliLines.join("\n"),
    });
  }

  return {
    fileName,
    version,
    fileSize,
    checksum,
    signatureHex,
    stringCount: stringIdsSize,
    typeCount: typeIdsSize,
    protoCount: protoIdsSize,
    fieldCount: fieldIdsSize,
    methodCount: methodIdsSize,
    classCount: classDefsSize,
    classes,
    sampleStrings: strings.filter((s) => s.length >= 3 && s.length <= 160).slice(0, 200),
    urls: Array.from(urlsSet),
  };
}
