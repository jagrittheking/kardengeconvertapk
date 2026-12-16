import JSZip from "jszip";
import type { ParsedApkResult } from "./types";

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function baseProjectName(fileName: string): string {
  return fileName.replace(/\.apk$/i, "") || "app";
}

function buildGradleKts(result: ParsedApkResult): string {
  const minSdk = /^\d+$/.test(result.manifest.minSdkVersion)
    ? result.manifest.minSdkVersion
    : "24";
  const targetSdk = /^\d+$/.test(result.manifest.targetSdkVersion)
    ? result.manifest.targetSdkVersion
    : "34";
  const compileSdk = /^\d+$/.test(result.manifest.compileSdkVersion)
    ? result.manifest.compileSdkVersion
    : targetSdk;
  const vCode = /^\d+$/.test(result.manifest.versionCode)
    ? result.manifest.versionCode
    : "1";
  const vName = result.manifest.versionName !== "—" ? result.manifest.versionName : "1.0.0";

  return `plugins {
    id("com.android.application")
}

android {
    namespace = "${result.manifest.packageName}"
    compileSdk = ${compileSdk}

    defaultConfig {
        applicationId = "${result.manifest.packageName}"
        minSdk = ${minSdk}
        targetSdk = ${targetSdk}
        versionCode = ${vCode}
        versionName = "${vName}"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }
}
`;
}

export async function exportOpenSourceZip(
  result: ParsedApkResult,
  rawApkBytes: Uint8Array,
): Promise<Blob> {
  const zip = new JSZip();
  const root = `${baseProjectName(result.fileName)}-src`;
  const sourceZip = await JSZip.loadAsync(rawApkBytes);

  zip.file(
    `${root}/settings.gradle.kts`,
    `rootProject.name = "${baseProjectName(result.fileName)}"\ninclude(":app")\n`,
  );
  zip.file(`${root}/app/build.gradle.kts`, buildGradleKts(result));
  zip.file(`${root}/app/src/main/AndroidManifest.xml`, result.manifest.rawXml);
  zip.file(`${root}/README.md`, buildMarkdownReport(result));

  // Add decompiled Java + Smali files
  for (const dex of result.dexFiles) {
    for (const cls of dex.classes) {
      const relPath = cls.javaName.replace(/\./g, "/");
      zip.file(`${root}/app/src/main/java/${relPath}.java`, cls.javaCode);
      zip.file(`${root}/app/src/main/smali/${relPath}.smali`, cls.smaliCode);
    }
  }

  // Copy decoded XMLs and raw resources/assets/libs
  const entryMap = new Map(result.entries.map((e) => [e.path, e]));
  for (const [path, fileObj] of Object.entries(sourceZip.files)) {
    if (fileObj.dir) continue;
    const parsedEntry = entryMap.get(path);
    if (path.startsWith("res/")) {
      if (parsedEntry?.decodedText && path.endsWith(".xml")) {
        zip.file(`${root}/app/src/main/${path}`, parsedEntry.decodedText);
      } else {
        zip.file(`${root}/app/src/main/${path}`, await fileObj.async("uint8array"));
      }
    } else if (path.startsWith("assets/")) {
      zip.file(`${root}/app/src/main/${path}`, await fileObj.async("uint8array"));
    } else if (path.startsWith("lib/")) {
      const abiPath = path.replace(/^lib\//, "");
      zip.file(`${root}/app/src/main/jniLibs/${abiPath}`, await fileObj.async("uint8array"));
    }
  }

  return zip.generateAsync({ type: "blob", compression: "DEFLATE" });
}

export async function exportDexSmaliZip(
  result: ParsedApkResult,
  rawApkBytes: Uint8Array,
): Promise<Blob> {
  const zip = new JSZip();
  const sourceZip = await JSZip.loadAsync(rawApkBytes);

  for (const dex of result.dexFiles) {
    const rawDex = sourceZip.file(dex.fileName);
    if (rawDex) {
      zip.file(`raw-dex/${dex.fileName}`, await rawDex.async("uint8array"));
    }
    for (const cls of dex.classes) {
      const rel = cls.javaName.replace(/\./g, "/");
      zip.file(`java/${rel}.java`, cls.javaCode);
      zip.file(`smali/${rel}.smali`, cls.smaliCode);
    }
  }

  return zip.generateAsync({ type: "blob", compression: "DEFLATE" });
}

export async function exportAssetsAndResZip(
  result: ParsedApkResult,
  rawApkBytes: Uint8Array,
): Promise<Blob> {
  const zip = new JSZip();
  const sourceZip = await JSZip.loadAsync(rawApkBytes);
  const entryMap = new Map(result.entries.map((e) => [e.path, e]));

  for (const [path, fileObj] of Object.entries(sourceZip.files)) {
    if (fileObj.dir) continue;
    if (path.startsWith("res/") || path.startsWith("assets/") || path === "resources.arsc") {
      const parsed = entryMap.get(path);
      if (parsed?.decodedText && path.endsWith(".xml")) {
        zip.file(path, parsed.decodedText);
      } else {
        zip.file(path, await fileObj.async("uint8array"));
      }
    }
  }

  if (result.resourceTable) {
    zip.file(
      "resources-summary.json",
      JSON.stringify(result.resourceTable, null, 2),
    );
  }

  return zip.generateAsync({ type: "blob", compression: "DEFLATE" });
}

export async function exportCleanZip(rawApkBytes: Uint8Array): Promise<Blob> {
  const sourceZip = await JSZip.loadAsync(rawApkBytes);
  const out = new JSZip();
  for (const [path, fileObj] of Object.entries(sourceZip.files)) {
    if (!fileObj.dir) {
      out.file(path, await fileObj.async("uint8array"));
    }
  }
  return out.generateAsync({ type: "blob", compression: "DEFLATE" });
}

export function buildMarkdownReport(result: ParsedApkResult): string {
  const { manifest, dexFiles, signature, frameworks, findings, extractedUrls } = result;
  const totalClasses = dexFiles.reduce((acc, d) => acc + d.classCount, 0);
  const totalMethods = dexFiles.reduce((acc, d) => acc + d.methodCount, 0);

  return `# APK Conversion & Static Analysis Report

- **File**: \`${result.fileName}\`
- **Package**: \`${manifest.packageName}\`
- **Version**: \`${manifest.versionName}\` (code \`${manifest.versionCode}\`)
- **SDK**: min \`${manifest.minSdkVersion}\` / target \`${manifest.targetSdkVersion}\`
- **Size**: ${(result.fileSize / 1024).toFixed(1)} KB (${result.totalEntries} entries)
- **SHA-256**: \`${result.sha256}\`
- **DEX Summary**: ${dexFiles.length} file(s), ${totalClasses} classes, ${totalMethods} methods

## Detected Frameworks & Runtimes
${frameworks.length ? frameworks.map((f) => `- **${f.name}** (${f.category}): ${f.evidence}`).join("\n") : "- Standard Android runtime"}

## Signing Information
- APK Signature v1 (JAR): ${signature.v1Present ? "Present" : "Not present"}
- APK Signature Scheme v2: ${signature.v2BlockDetected ? "Detected" : "Not detected"}
- APK Signature Scheme v3: ${signature.v3BlockDetected ? "Detected" : "Not detected"}

## Permissions (${manifest.permissions.length})
${manifest.permissions.length ? manifest.permissions.map((p) => `- \`${p}\``).join("\n") : "- None declared"}

## Security & Configuration Findings (${findings.length})
${findings.length ? findings.map((f) => `- **[${f.severity.toUpperCase()}] ${f.title}**: ${f.description}${f.evidence ? ` (\`${f.evidence}\`)` : ""}`).join("\n") : "- No automated findings flagged"}

## Extracted URLs (${extractedUrls.length})
${extractedUrls.length ? extractedUrls.slice(0, 50).map((u) => `- \`${u}\``).join("\n") : "- None detected"}
`;
}

export function buildJsonReport(result: ParsedApkResult): string {
  const serializable = {
    ...result,
    entries: result.entries.map(({ bytes: _b, previewUrl: _p, ...rest }) => rest),
  };
  return JSON.stringify(serializable, null, 2);
}
