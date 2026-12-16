import JSZip from "jszip";
import { decodeBinaryXml, extractManifestMetadata, isBinaryXml } from "./axml";
import { decodeUtf8 } from "./binaryReader";
import { parseDexFile } from "./dex";
import { parseResourcesArsc } from "./resources";
import type {
  ApkFileEntry,
  DexFileSummary,
  FrameworkSignature,
  ManifestMetadata,
  ParsedApkResult,
  SecurityFinding,
  SignatureInfo,
} from "./types";

const DANGEROUS_PERMISSIONS = new Set([
  "android.permission.READ_CONTACTS",
  "android.permission.WRITE_CONTACTS",
  "android.permission.READ_CALL_LOG",
  "android.permission.WRITE_CALL_LOG",
  "android.permission.CAMERA",
  "android.permission.RECORD_AUDIO",
  "android.permission.ACCESS_FINE_LOCATION",
  "android.permission.ACCESS_COARSE_LOCATION",
  "android.permission.ACCESS_BACKGROUND_LOCATION",
  "android.permission.READ_EXTERNAL_STORAGE",
  "android.permission.WRITE_EXTERNAL_STORAGE",
  "android.permission.MANAGE_EXTERNAL_STORAGE",
  "android.permission.READ_PHONE_STATE",
  "android.permission.READ_SMS",
  "android.permission.SEND_SMS",
  "android.permission.RECEIVE_SMS",
  "android.permission.REQUEST_INSTALL_PACKAGES",
  "android.permission.SYSTEM_ALERT_WINDOW",
]);

function guessMimeType(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith(".xml")) return "application/xml";
  if (lower.endsWith(".json")) return "application/json";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".svg")) return "image/svg+xml";
  if (lower.endsWith(".dex")) return "application/vnd.android.dex";
  if (lower.endsWith(".so")) return "application/x-sharedlib";
  if (lower.endsWith(".txt") || lower.endsWith(".properties") || lower.endsWith(".mf") || lower.endsWith(".sf")) {
    return "text/plain";
  }
  if (lower.endsWith(".js") || lower.endsWith(".bundle")) return "application/javascript";
  if (lower.endsWith(".html") || lower.endsWith(".htm")) return "text/html";
  return "application/octet-stream";
}

function categorizePath(path: string): ApkFileEntry["category"] {
  if (path === "AndroidManifest.xml") return "manifest";
  if (/^classes\d*\.dex$/i.test(path)) return "dex";
  if (path.startsWith("res/") || path === "resources.arsc") return "resources";
  if (path.startsWith("assets/")) return "assets";
  if (path.startsWith("lib/")) return "native";
  if (path.startsWith("META-INF/")) return "signature";
  if (path.startsWith("kotlin/")) return "kotlin";
  return "other";
}

async function computeSha256(bytes: Uint8Array): Promise<string> {
  try {
    if (typeof crypto !== "undefined" && crypto.subtle) {
      const digest = await crypto.subtle.digest("SHA-256", bytes.slice().buffer);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    }
  } catch {
    // Fallback for environments without crypto.subtle
  }
  let h = 0x811c9dc5;
  for (let i = 0; i < Math.min(bytes.length, 65536); i++) {
    h ^= bytes[i];
    h = Math.imul(h, 0x01000193);
  }
  return `fnv1a-${(h >>> 0).toString(16).padStart(8, "0")}`;
}

function detectApkSignatureBlocks(rawApk: Uint8Array, certFiles: string[]): SignatureInfo {
  // APK Signing Block magic: "APK Sig Block 42"
  const magic = [
    0x41, 0x50, 0x4b, 0x20, 0x53, 0x69, 0x67, 0x20,
    0x42, 0x6c, 0x6f, 0x63, 0x6b, 0x20, 0x34, 0x32,
  ];
  let v2BlockDetected = false;
  let v3BlockDetected = false;

  const searchStart = Math.max(0, rawApk.length - 2 * 1024 * 1024);
  for (let i = rawApk.length - 16; i >= searchStart; i--) {
    let match = true;
    for (let j = 0; j < 16; j++) {
      if (rawApk[i + j] !== magic[j]) {
        match = false;
        break;
      }
    }
    if (match) {
      v2BlockDetected = true;
      // Check for v3 scheme ID (0xf05368c0 little-endian: c0 68 53 f0) nearby
      const blockWindowStart = Math.max(0, i - 65536);
      for (let k = blockWindowStart; k < i - 4; k++) {
        if (
          rawApk[k] === 0xc0 &&
          rawApk[k + 1] === 0x68 &&
          rawApk[k + 2] === 0x53 &&
          rawApk[k + 3] === 0xf0
        ) {
          v3BlockDetected = true;
          break;
        }
      }
      break;
    }
  }

  return {
    v1Present: certFiles.some((f) => /\.(rsa|dsa|ec)$/i.test(f)),
    v2BlockDetected,
    v3BlockDetected,
    certFiles,
    signingSubjectHints: [],
  };
}

function detectFrameworks(
  paths: string[],
  dexFiles: DexFileSummary[],
): FrameworkSignature[] {
  const frameworks: FrameworkSignature[] = [];
  const pathSet = new Set(paths);
  const allClassNames = new Set<string>();
  for (const dex of dexFiles) {
    for (const cls of dex.classes) {
      allClassNames.add(cls.javaName);
    }
  }

  const hasPrefix = (prefix: string) => paths.some((p) => p.startsWith(prefix));
  const hasClassPrefix = (prefix: string) => {
    for (const c of allClassNames) {
      if (c.startsWith(prefix)) return true;
    }
    return false;
  };

  if (hasPrefix("kotlin/") || hasClassPrefix("kotlin.") || hasClassPrefix("kotlinx.")) {
    frameworks.push({
      name: "Kotlin",
      category: "Language",
      confidence: "Confirmed",
      evidence: hasPrefix("kotlin/") ? "kotlin/*.kotlin_builtins metadata" : "kotlin.* runtime classes",
    });
  } else if (dexFiles.length > 0) {
    frameworks.push({
      name: "Java / Dalvik",
      category: "Language",
      confidence: "Confirmed",
      evidence: `${dexFiles.length} DEX bytecode file(s)`,
    });
  }

  if (hasClassPrefix("androidx.compose.")) {
    frameworks.push({
      name: "Jetpack Compose",
      category: "Build / SDK",
      confidence: "Confirmed",
      evidence: "androidx.compose.* classes",
    });
  }

  if (paths.some((p) => p.endsWith("libflutter.so")) || hasPrefix("assets/flutter_assets/")) {
    frameworks.push({
      name: "Flutter",
      category: "Cross-Platform",
      confidence: "Confirmed",
      evidence: "libflutter.so / assets/flutter_assets",
    });
  }

  if (
    pathSet.has("assets/index.android.bundle") ||
    paths.some((p) => p.endsWith("libreactnativejni.so")) ||
    hasClassPrefix("com.facebook.react.")
  ) {
    frameworks.push({
      name: "React Native",
      category: "Cross-Platform",
      confidence: "Confirmed",
      evidence: "assets/index.android.bundle / libreactnativejni.so",
    });
  }

  if (paths.some((p) => p.endsWith("libunity.so")) || hasPrefix("assets/bin/Data/")) {
    frameworks.push({
      name: "Unity Engine",
      category: "Game Engine",
      confidence: "Confirmed",
      evidence: "libunity.so / assets/bin/Data",
    });
  }

  if (hasPrefix("assets/www/") && paths.some((p) => p.includes("cordova"))) {
    frameworks.push({
      name: "Apache Cordova / Capacitor",
      category: "Cross-Platform",
      confidence: "Confirmed",
      evidence: "assets/www/* & cordova bridge",
    });
  }

  if (paths.some((p) => p.endsWith("libmonodroid.so")) || hasPrefix("assemblies/")) {
    frameworks.push({
      name: "Xamarin / .NET MAUI",
      category: "Cross-Platform",
      confidence: "Confirmed",
      evidence: "libmonodroid.so / assemblies/",
    });
  }

  if (paths.some((p) => p.startsWith("lib/") && p.endsWith(".so"))) {
    frameworks.push({
      name: "Android NDK (Native C/C++)",
      category: "Build / SDK",
      confidence: "Confirmed",
      evidence: "ELF shared libraries in lib/",
    });
  }

  return frameworks;
}

function buildSecurityFindings(
  manifest: ManifestMetadata,
  signature: SignatureInfo,
  urls: string[],
): SecurityFinding[] {
  const findings: SecurityFinding[] = [];

  if (manifest.debuggable) {
    findings.push({
      id: "debuggable-true",
      severity: "high",
      title: "Application is marked android:debuggable=\"true\"",
      description:
        "Debuggable APKs allow debugger attachment and runtime memory inspection. Production builds should set android:debuggable=\"false\".",
    });
  }

  if (manifest.usesCleartextTraffic) {
    findings.push({
      id: "cleartext-traffic",
      severity: "medium",
      title: "Cleartext HTTP traffic is permitted",
      description:
        "android:usesCleartextTraffic=\"true\" enables unencrypted HTTP connections unless restricted by a network security config.",
    });
  }

  if (manifest.allowBackup) {
    findings.push({
      id: "allow-backup",
      severity: "low",
      title: "android:allowBackup is enabled (default true)",
      description:
        "App data can be included in ADB or cloud backups unless explicitly opted out or scoped with fullBackupContent.",
    });
  }

  const dangerous = manifest.permissions.filter((p) => DANGEROUS_PERMISSIONS.has(p));
  if (dangerous.length > 0) {
    findings.push({
      id: "dangerous-permissions",
      severity: "info",
      title: `${dangerous.length} sensitive runtime permission(s) declared`,
      description: "Permissions requiring explicit user consent or special OS capabilities.",
      evidence: dangerous.join(", "),
    });
  }

  const exportedNoPerm = manifest.components.filter(
    (c) => c.exported === "true" && !c.permission && !c.actions.includes("android.intent.action.MAIN"),
  );
  if (exportedNoPerm.length > 0) {
    findings.push({
      id: "exported-components",
      severity: "medium",
      title: `${exportedNoPerm.length} exported component(s) without android:permission`,
      description:
        "Exported activities, services, receivers, or providers without a permission guard can be invoked by other apps on the device.",
      evidence: exportedNoPerm.map((c) => `${c.type}: ${c.name}`).join(", "),
    });
  }

  const httpUrls = urls.filter((u) => u.startsWith("http://"));
  if (httpUrls.length > 0) {
    findings.push({
      id: "http-endpoints",
      severity: "low",
      title: `${httpUrls.length} unencrypted http:// endpoint string(s) found`,
      description: "Plaintext URLs detected in DEX strings or manifests.",
      evidence: httpUrls.slice(0, 6).join(", "),
    });
  }

  if (!signature.v1Present && !signature.v2BlockDetected && !signature.v3BlockDetected) {
    findings.push({
      id: "unsigned-apk",
      severity: "high",
      title: "No APK signing certificate or v2/v3 block detected",
      description: "Android devices require APKs to be signed (v1/v2/v3) prior to installation.",
    });
  }

  return findings;
}

export async function parseApkBuffer(
  fileName: string,
  buffer: ArrayBuffer | Uint8Array,
  options?: { isSample?: boolean; onProgress?: (stage: string, pct: number) => void },
): Promise<ParsedApkResult> {
  const start = performance.now();
  const rawBytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const progress = options?.onProgress ?? (() => {});

  progress("Verifying archive & computing SHA-256...", 10);
  const sha256 = await computeSha256(rawBytes);

  progress("Unpacking APK ZIP entries...", 22);
  const zip = await JSZip.loadAsync(rawBytes);
  const fileEntries = Object.values(zip.files);

  progress("Parsing resources.arsc string table...", 36);
  const arscEntry = zip.file("resources.arsc");
  const arscBytes = arscEntry ? await arscEntry.async("uint8array") : null;
  const resourceTable = arscBytes ? parseResourcesArsc(arscBytes) : null;

  progress("Decoding AndroidManifest.xml (AXML)...", 48);
  const manifestEntry = zip.file("AndroidManifest.xml");
  let manifestXml = '<?xml version="1.0" encoding="utf-8"?>\n<!-- AndroidManifest.xml not found -->';
  if (manifestEntry) {
    const manifestBytes = await manifestEntry.async("uint8array");
    manifestXml = decodeBinaryXml(manifestBytes, resourceTable?.resolvedValues);
  }
  const manifest = extractManifestMetadata(manifestXml);

  progress("Disassembling Dalvik classes*.dex bytecode...", 64);
  const dexNames = fileEntries
    .filter((f) => !f.dir && /^classes\d*\.dex$/i.test(f.name))
    .map((f) => f.name)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  const dexFiles: DexFileSummary[] = [];
  const allUrls = new Set<string>();
  for (const dexName of dexNames) {
    const f = zip.file(dexName);
    if (!f) continue;
    const dexBytes = await f.async("uint8array");
    const parsedDex = parseDexFile(dexName, dexBytes);
    dexFiles.push(parsedDex);
    for (const url of parsedDex.urls) {
      allUrls.add(url);
    }
  }

  progress("Inspecting resources, assets & native ABIs...", 82);
  const entries: ApkFileEntry[] = [];
  const nativeAbisSet = new Set<string>();
  const certFiles: string[] = [];
  let totalUncompressedSize = 0;

  for (const f of fileEntries) {
    const category = categorizePath(f.name);
    const mimeType = guessMimeType(f.name);
    // Access internal metadata safely if present
    const internal = f as unknown as {
      _data?: { uncompressedSize?: number; compressedSize?: number };
    };
    const estSize = internal._data?.uncompressedSize ?? 0;
    const estComp = internal._data?.compressedSize ?? 0;

    if (f.dir) {
      entries.push({
        path: f.name,
        size: 0,
        compressedSize: 0,
        isDirectory: true,
        category,
        mimeType: "inode/directory",
      });
      continue;
    }

    if (category === "signature") certFiles.push(f.name);
    if (f.name.startsWith("lib/")) {
      const parts = f.name.split("/");
      if (parts.length >= 3 && parts[1]) nativeAbisSet.add(parts[1]);
    }

    // Load bytes for text/XML/manifest/images up to 4 MB so UI previews work immediately
    let bytes: Uint8Array | undefined;
    let decodedText: string | undefined;
    let previewUrl: string | undefined;

    const shouldHydrate =
      f.name === "AndroidManifest.xml" ||
      (estSize <= 2 * 1024 * 1024 &&
        (mimeType.startsWith("image/") ||
          mimeType === "application/xml" ||
          mimeType === "application/json" ||
          mimeType === "text/plain" ||
          mimeType === "text/html" ||
          category === "signature"));

    if (shouldHydrate) {
      bytes = await f.async("uint8array");
      if (f.name === "AndroidManifest.xml") {
        decodedText = manifestXml;
      } else if (mimeType === "application/xml") {
        decodedText = isBinaryXml(bytes)
          ? decodeBinaryXml(bytes, resourceTable?.resolvedValues)
          : decodeUtf8(bytes);
      } else if (
        mimeType === "application/json" ||
        mimeType === "text/plain" ||
        mimeType === "text/html" ||
        (category === "signature" && /\.(mf|sf)$/i.test(f.name))
      ) {
        decodedText = decodeUtf8(bytes);
      } else if (mimeType.startsWith("image/") && typeof URL !== "undefined" && typeof Blob !== "undefined") {
        previewUrl = URL.createObjectURL(new Blob([bytes.slice().buffer], { type: mimeType }));
      }
    }

    const actualSize = bytes?.length ?? estSize;
    totalUncompressedSize += actualSize;

    entries.push({
      path: f.name,
      size: actualSize,
      compressedSize: estComp,
      isDirectory: false,
      category,
      mimeType,
      decodedText,
      previewUrl,
      bytes,
    });
  }

  entries.sort((a, b) => a.path.localeCompare(b.path));

  progress("Running security & framework audit...", 95);
  const signature = detectApkSignatureBlocks(rawBytes, certFiles);
  const frameworks = detectFrameworks(
    entries.map((e) => e.path),
    dexFiles,
  );
  const extractedUrls = Array.from(allUrls).sort();
  const findings = buildSecurityFindings(manifest, signature, extractedUrls);

  progress("Conversion ready", 100);

  return {
    fileName,
    fileSize: rawBytes.length,
    sha256,
    parsedAt: new Date().toISOString(),
    parseDurationMs: Math.round(performance.now() - start),
    totalEntries: entries.filter((e) => !e.isDirectory).length,
    totalUncompressedSize,
    manifest,
    dexFiles,
    resourceTable,
    entries,
    frameworks,
    nativeAbis: Array.from(nativeAbisSet).sort(),
    signature,
    findings,
    extractedUrls,
    isSample: options?.isSample,
  };
}
