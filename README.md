# kardengeconvertapk

Client-side `.apk` converter and static analysis workbench built with React, TypeScript, Tailwind CSS, and an editorial developer-tool design system inspired by `ibelick/ui-skills`.

## Features

- **APK → Open-Source Gradle Project (`.zip`)**: Generates an Android Studio-ready project tree containing `settings.gradle.kts`, `app/build.gradle.kts`, decoded `AndroidManifest.xml`, reconstructed `.java` classes, `.smali` bytecode, `res/`, `assets/`, and `jniLibs/`.
- **APK → Java & Dalvik Smali**: Parses `classes*.dex` (`header_item`, `string_ids`, `type_ids`, `proto_ids`, `field_ids`, `method_ids`, `class_defs`, `code_item`) directly in the browser.
- **APK → Decoded `AndroidManifest.xml`**: Binary AXML parser converting compiled Android binary XML into readable UTF-8 XML.
- **APK → Resources & Assets**: Parses `resources.arsc` string tables and extracts icons, drawables, fonts, JSON configs, and native `.so` libraries.
- **APK → Security & Architecture Audit**: Framework detection (Kotlin, Jetpack Compose, Flutter, React Native, Unity, NDK), v1/v2/v3 signing inspection, permissions & exported component checks, and URL extraction.
- **APK → Standard `.zip`**: Cleanly repackages any `.apk` into a standard `.zip` archive.

## Local Development

```bash
npm install
npm run dev
```

## Verification

```bash
npm run typecheck
npm test
npm run build
```
