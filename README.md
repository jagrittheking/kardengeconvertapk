# kardengeconvertapk

APK converter, decompiler, and reverse-engineering workbench built with React, TypeScript, Tailwind CSS, and an editorial developer-tool design system inspired by `ibelick/ui-skills`.

## Capabilities

- **Dual Decompilation Engine**:
  - **Browser Engine (works everywhere, zero upload limits)**: Client-side binary AXML decoder (`AndroidManifest.xml`), Dalvik DEX parser/disassembler, `resources.arsc` parser, stack/framework detector, and security auditor.
  - **Local Native Engine (`repos/jadx` + `repos/apktool`)**: Compiles and executes real **JADX** and **Apktool** locally via `server/engine.mjs` (`http://localhost:4177`), seamlessly upgrading both `localhost` and `https://kardengeconvertapk.vercel.app` when running locally.
- **Open-Source RE Repositories Browser**: Browse and read upstream source files from `frida`, `jadx`, `apktool`, and `ghidra`, plus tailored CLI commands for any loaded `.apk`.
- **Downloadable Exports**:
  - Open-Source Gradle Project (`.zip`)
  - Real JADX Java Source (`.zip`) & Apktool Smali/Resources (`.zip`)
  - Decoded `AndroidManifest.xml` (`.xml`)
  - Resources & Assets Bundle (`.zip`)
  - Security & Architecture Audit Report (`.md` / `.json`)
  - Standard `.zip` repackage

## Local Setup (with Native JADX & Apktool)

```bash
npm install
npm run build:tools   # Clones frida/jadx/apktool/ghidra into repos/ & compiles JADX + Apktool
npm run dev:full      # Starts local native engine (:4177) + Vite UI (:5173)
```

## Verification

```bash
npm run typecheck
npm test
npm run build
```
