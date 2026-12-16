export type ConversionTarget =
  | "open-source"
  | "manifest"
  | "dex-smali"
  | "assets-res"
  | "security-report"
  | "clean-zip";

export interface ManifestComponent {
  type: "activity" | "service" | "receiver" | "provider";
  name: string;
  exported: string | null;
  permission: string | null;
  actions: string[];
  categories: string[];
  schemes: string[];
}

export interface ManifestMetadata {
  packageName: string;
  versionCode: string;
  versionName: string;
  minSdkVersion: string;
  targetSdkVersion: string;
  compileSdkVersion: string;
  appLabel: string;
  debuggable: boolean;
  allowBackup: boolean;
  usesCleartextTraffic: boolean;
  permissions: string[];
  features: string[];
  components: ManifestComponent[];
  rawXml: string;
}

export interface DexMethodInfo {
  name: string;
  returnType: string;
  params: string[];
  accessFlags: string[];
  instructionCount: number;
  instructions: string[];
}

export interface DexFieldInfo {
  name: string;
  type: string;
  accessFlags: string[];
  isStatic: boolean;
}

export interface DexClassInfo {
  descriptor: string;
  javaName: string;
  packageName: string;
  simpleName: string;
  superClass: string;
  interfaces: string[];
  sourceFile: string | null;
  accessFlags: string[];
  fields: DexFieldInfo[];
  methods: DexMethodInfo[];
  javaCode: string;
  smaliCode: string;
}

export interface DexFileSummary {
  fileName: string;
  version: string;
  fileSize: number;
  checksum: string;
  signatureHex: string;
  stringCount: number;
  typeCount: number;
  protoCount: number;
  fieldCount: number;
  methodCount: number;
  classCount: number;
  classes: DexClassInfo[];
  sampleStrings: string[];
  urls: string[];
}

export interface ResourceTableSummary {
  packageCount: number;
  packages: Array<{ id: number; name: string }>;
  stringPoolCount: number;
  sampleStrings: string[];
  resolvedValues: Record<string, string>;
}

export interface ApkFileEntry {
  path: string;
  size: number;
  compressedSize: number;
  isDirectory: boolean;
  category:
    | "manifest"
    | "dex"
    | "resources"
    | "assets"
    | "native"
    | "signature"
    | "kotlin"
    | "other";
  mimeType: string;
  decodedText?: string;
  previewUrl?: string;
  bytes?: Uint8Array;
}

export interface SecurityFinding {
  id: string;
  severity: "high" | "medium" | "low" | "info";
  title: string;
  description: string;
  evidence?: string;
}

export interface FrameworkSignature {
  name: string;
  category: "Language" | "Cross-Platform" | "Game Engine" | "Build / SDK";
  confidence: "Confirmed" | "Likely";
  evidence: string;
}

export interface SignatureInfo {
  v1Present: boolean;
  v2BlockDetected: boolean;
  v3BlockDetected: boolean;
  certFiles: string[];
  signingSubjectHints: string[];
}

export interface ParsedApkResult {
  fileName: string;
  fileSize: number;
  sha256: string;
  parsedAt: string;
  parseDurationMs: number;
  totalEntries: number;
  totalUncompressedSize: number;
  manifest: ManifestMetadata;
  dexFiles: DexFileSummary[];
  resourceTable: ResourceTableSummary | null;
  entries: ApkFileEntry[];
  frameworks: FrameworkSignature[];
  nativeAbis: string[];
  signature: SignatureInfo;
  findings: SecurityFinding[];
  extractedUrls: string[];
  isSample?: boolean;
}
