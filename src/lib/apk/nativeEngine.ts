export interface NativeEngineHealth {
  ok: boolean;
  engine: string;
  tools: {
    jadx: { installed: boolean; path: string | null };
    apktool: { installed: boolean; path: string | null };
    ghidra: { installed: boolean; path: string | null };
    frida: { installed: boolean; path: string | null };
  };
}

export interface NativeDecompileFile {
  path: string;
  content: string;
}

export interface NativeToolStats {
  code: number;
  durationMs: number;
  stdout: string;
  stderr: string;
  totalFiles: number;
  javaCount?: number;
  smaliCount?: number;
}

export interface GhidraNativeReport {
  code: number;
  durationMs: number;
  processorSpecs: string[];
  libraryCount: number;
  libraries: Array<{
    path: string;
    size: number;
    elfHeader: string;
    jniExports: string[];
    totalExports: number;
  }>;
  reportText: string;
}

export interface FridaEngineOutput {
  code: number;
  durationMs: number;
  version: string | null;
  devicesOutput: string;
  packageName: string;
  targetClasses: string[];
  hookScript: string;
  traceCommand: string;
}

export interface NativeDecompileResult {
  ok: boolean;
  jobId: string;
  fileName: string;
  jadx: NativeToolStats | null;
  apktool: NativeToolStats | null;
  ghidraNative: GhidraNativeReport;
  frida: FridaEngineOutput;
  manifestXml: string | null;
  apktoolYml: string | null;
  javaFiles: NativeDecompileFile[];
  smaliFiles: NativeDecompileFile[];
}

export function getDefaultEngineBaseUrl(): string {
  if (typeof window === "undefined") return "";
  const host = window.location.hostname;
  if (host === "localhost" || host === "127.0.0.1") {
    return ""; // Same-origin on :4177 or Vite proxy on :5173
  }
  return "http://localhost:4177";
}

export async function checkNativeEngineHealth(
  baseUrl: string,
): Promise<NativeEngineHealth | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1800);
    const res = await fetch(`${baseUrl}/api/health`, {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as NativeEngineHealth;
    return data.ok ? data : null;
  } catch {
    return null;
  }
}

export async function runNativeDecompile(
  baseUrl: string,
  fileName: string,
  apkBytes: Uint8Array,
): Promise<NativeDecompileResult> {
  const res = await fetch(`${baseUrl}/api/decompile`, {
    method: "POST",
    headers: {
      "Content-Type": "application/octet-stream",
      "X-Apk-Filename": encodeURIComponent(fileName),
    },
    body: apkBytes.slice().buffer,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Native engine error (${res.status}): ${text}`);
  }
  return (await res.json()) as NativeDecompileResult;
}
