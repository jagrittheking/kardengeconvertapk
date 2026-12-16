import { useCallback, useRef, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Code2,
  FileCode2,
  FileJson,
  FolderGit2,
  FolderOpen,
  Lock,
  ShieldCheck,
  Sparkles,
  Upload,
} from "lucide-react";
import { AssetsExplorer } from "./components/AssetsExplorer";
import { ConversionHub } from "./components/ConversionHub";
import { ManifestInspector } from "./components/ManifestInspector";
import { OpenSourceReposView } from "./components/OpenSourceReposView";
import { SecurityAuditView } from "./components/SecurityAuditView";
import { SourceExplorer } from "./components/SourceExplorer";
import { parseApkBuffer } from "./lib/apk/analyzer";
import { createSampleApkBuffer } from "./lib/apk/sampleApk";
import type { ParsedApkResult } from "./lib/apk/types";

type ActiveTab = "conversions" | "source" | "manifest" | "assets" | "security" | "repos";

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function App() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [progressStage, setProgressStage] = useState("");
  const [progressPct, setProgressPct] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [rawBytes, setRawBytes] = useState<Uint8Array | null>(null);
  const [result, setResult] = useState<ParsedApkResult | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>("conversions");
  const [showStandaloneRepos, setShowStandaloneRepos] = useState(false);

  const processApkBytes = useCallback(
    async (fileName: string, bytes: Uint8Array, isSample = false) => {
      setErrorMsg(null);
      setIsParsing(true);
      setProgressStage("Initializing APK parser...");
      setProgressPct(5);
      try {
        const parsed = await parseApkBuffer(fileName, bytes, {
          isSample,
          onProgress: (stage, pct) => {
            setProgressStage(stage);
            setProgressPct(pct);
          },
        });
        setRawBytes(bytes);
        setResult(parsed);
        setActiveTab("conversions");
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? `Failed to parse APK: ${err.message}`
            : "Failed to parse APK archive. Make sure the file is a valid .apk package.",
        );
      } finally {
        setIsParsing(false);
      }
    },
    [],
  );

  const handleFiles = useCallback(
    async (files: FileList | null) => {
      if (!files || files.length === 0) return;
      const file = files[0];
      const buffer = await file.arrayBuffer();
      await processApkBytes(file.name, new Uint8Array(buffer), false);
    },
    [processApkBytes],
  );

  const handleLoadSample = useCallback(async () => {
    const sampleBytes = await createSampleApkBuffer();
    await processApkBytes("sample-converter-demo.apk", sampleBytes, true);
  }, [processApkBytes]);

  const totalClasses =
    result?.dexFiles.reduce((acc, d) => acc + d.classCount, 0) ?? 0;

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#151515]">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-[#EDEDED] bg-white/95 backdrop-blur-xs">
        <div className="container-7xl h-14 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => {
              setResult(null);
              setRawBytes(null);
              setErrorMsg(null);
              setShowStandaloneRepos(false);
            }}
            className="flex items-center gap-2.5 text-left cursor-pointer"
          >
            <img
              src="/logo.png"
              alt="kardengeconvertapk logo"
              className="h-8 w-8 rounded-lg ring-1 ring-[#EDEDED] object-cover"
            />
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold tracking-tight text-[#151515]">
                kardengeconvertapk
              </span>
              <span className="hidden sm:inline-block type-code rounded bg-[#F5F5F5] px-1.5 py-0.5 text-[11px] text-[#757575]">
                APK → *
              </span>
            </div>
          </button>

          <div className="flex items-center gap-2">
            <span className="hidden md:inline-flex items-center gap-1.5 type-body-sm text-[#757575] mr-2">
              <Lock className="h-3.5 w-3.5 text-[#1F78FF]" />
              100% Client-Side Processing
            </span>
            <button
              type="button"
              onClick={() => {
                if (result) {
                  setActiveTab("repos");
                } else {
                  setShowStandaloneRepos((prev) => !prev);
                }
              }}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium ring-1 transition-colors cursor-pointer ${
                (result && activeTab === "repos") || (!result && showStandaloneRepos)
                  ? "bg-[#E5F0FF] text-[#1F78FF] ring-[#BFDBFE]"
                  : "bg-white text-[#151515] ring-[#EDEDED] hover:bg-[#F5F5F5]"
              }`}
            >
              <FolderGit2 className="h-3.5 w-3.5" />
              RE Repos (4)
            </button>
            <button
              type="button"
              onClick={handleLoadSample}
              disabled={isParsing}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white px-3 text-xs font-medium text-[#151515] ring-1 ring-[#EDEDED] hover:bg-[#F5F5F5] transition-colors cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#1F78FF]" />
              Sample APK
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isParsing}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#151515] px-3 text-xs font-medium text-white hover:bg-[#2a2a2a] transition-colors cursor-pointer disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" />
              {result ? "New .apk" : "Select .apk"}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".apk,.zip,application/vnd.android.package-archive"
              className="hidden"
              onChange={(e) => {
                handleFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </div>
        </div>
      </header>

      {/* Main */}
      <main className="flex-1 py-8">
        <div className="container-7xl space-y-8">
          {/* Parsing Progress */}
          {isParsing && (
            <div className="rounded-xl bg-[#FAFAFA] p-6 ring-1 ring-[#EDEDED]">
              <div className="flex items-center justify-between text-xs font-medium text-[#151515] mb-2">
                <span>{progressStage}</span>
                <span className="type-code text-[#757575]">{progressPct}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EDEDED]">
                <div
                  className="h-full bg-[#1F78FF] transition-all duration-200"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          )}

          {/* Error Banner */}
          {errorMsg && (
            <div className="rounded-xl bg-[#FEF2F2] p-4 ring-1 ring-[#FECACA] text-xs text-[#B91C1C]">
              {errorMsg}
            </div>
          )}

          {/* Standalone Open-Source RE Repos Explorer */}
          {!result && !isParsing && showStandaloneRepos && (
            <OpenSourceReposView />
          )}

          {/* Empty State / Landing */}
          {!result && !isParsing && !showStandaloneRepos && (
            <div className="space-y-10">
              <div className="max-w-3xl space-y-3 pt-2">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-[#E5F0FF] px-2.5 py-0.5 text-xs font-medium text-[#1F78FF]">
                  In-Browser Binary AXML, DEX &amp; Resource Engine
                </div>
                <h1 className="type-h1 text-[#151515]">
                  Turn any <span className="font-mono text-[0.9em]">.apk</span> into open-source code, manifests, assets &amp; audit reports.
                </h1>
                <p className="type-body-md text-[#757575] max-w-2xl">
                  Drop an Android package below to decompile Dalvik bytecode into Java and Smali, decode binary{" "}
                  <code>AndroidManifest.xml</code>, extract icons and assets, and download everything directly—no server uploads, no file size caps.
                </p>
              </div>

              {/* Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  handleFiles(e.dataTransfer.files);
                }}
                className={`rounded-xl border border-dashed p-10 text-center transition-colors ${
                  isDragging
                    ? "border-[#1F78FF] bg-[#E5F0FF]/40"
                    : "border-[#D4D4D4] bg-[#FAFAFA] hover:bg-[#F5F5F5]/60"
                }`}
              >
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-white ring-1 ring-[#EDEDED] shadow-2xs">
                  <Upload className="h-5 w-5 text-[#151515]" />
                </div>
                <h2 className="mt-4 text-base font-medium text-[#151515]">
                  Drop an .apk file here to start converting
                </h2>
                <p className="mt-1 type-body-sm text-[#757575]">
                  Supports multi-DEX, Kotlin, Jetpack Compose, Flutter, React Native, Unity &amp; NDK packages.
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#151515] px-5 text-sm font-medium text-white hover:bg-[#2a2a2a] transition-colors cursor-pointer"
                  >
                    Choose .apk file
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleLoadSample}
                    className="inline-flex h-10 items-center gap-2 rounded-xl bg-white px-5 text-sm font-medium text-[#151515] ring-1 ring-[#EDEDED] hover:bg-[#F5F5F5] transition-colors cursor-pointer"
                  >
                    <Sparkles className="h-4 w-4 text-[#1F78FF]" />
                    Try with Sample APK
                  </button>
                </div>
              </div>

              {/* Capabilities overview */}
              <div className="space-y-3">
                <div className="type-body-sm font-medium text-[#757575] uppercase tracking-wider">
                  Supported Conversions &amp; Exports
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {[
                    {
                      icon: Code2,
                      title: "APK → Open-Source Gradle Project",
                      desc: "Generates a full Android Studio folder layout with Java classes, Smali, decoded XMLs, and Gradle KTS.",
                    },
                    {
                      icon: FileCode2,
                      title: "APK → Java & Dalvik Smali",
                      desc: "Parses classes*.dex string, type, proto, field, and method tables and disassembles Dalvik opcodes.",
                    },
                    {
                      icon: FileJson,
                      title: "APK → Decoded AndroidManifest.xml",
                      desc: "Turns binary AXML into clean UTF-8 XML with resolved resource references and intent-filter breakdown.",
                    },
                    {
                      icon: FolderOpen,
                      title: "APK → Icons, Drawables & Assets",
                      desc: "Parses resources.arsc and lets you preview or download PNG/WebP icons, JSON configs, and native .so libs.",
                    },
                    {
                      icon: ShieldCheck,
                      title: "APK → Security & Stack Audit",
                      desc: "Detects frameworks, v1/v2/v3 signing blocks, exported components, permissions, and embedded endpoints.",
                    },
                    {
                      icon: CheckCircle2,
                      title: "APK → Standard ZIP & JSON Metadata",
                      desc: "Repackage any APK into a universal .zip or export complete structured package telemetry as JSON/Markdown.",
                    },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <div
                        key={item.title}
                        className="rounded-xl bg-white p-5 ring-1 ring-[#EDEDED] shadow-2xs"
                      >
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#F5F5F5] text-[#151515]">
                          <Icon className="h-4 w-4" />
                        </div>
                        <h3 className="mt-3 text-sm font-medium text-[#151515]">
                          {item.title}
                        </h3>
                        <p className="mt-1 type-body-sm text-[#757575]">
                          {item.desc}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Loaded Workspace */}
          {result && rawBytes && !isParsing && (
            <div className="space-y-6">
              {/* Summary Bar */}
              <div className="rounded-xl bg-[#FAFAFA] p-4 sm:p-5 ring-1 ring-[#EDEDED] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="type-h2 text-[#151515] truncate">
                      {result.manifest.appLabel || result.fileName}
                    </h1>
                    {result.isSample && (
                      <span className="type-code rounded bg-[#E5F0FF] px-2 py-0.5 text-[11px] text-[#1F78FF]">
                        Sample APK
                      </span>
                    )}
                    {result.frameworks.map((fw) => (
                      <span
                        key={fw.name}
                        className="type-code rounded bg-white px-2 py-0.5 text-[11px] text-[#151515] ring-1 ring-[#EDEDED]"
                      >
                        {fw.name}
                      </span>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 type-code text-[#757575]">
                    <span>{result.manifest.packageName}</span>
                    <span>v{result.manifest.versionName} ({result.manifest.versionCode})</span>
                    <span>{formatFileSize(result.fileSize)}</span>
                    <span>{result.totalEntries} files</span>
                    <span>Parsed in {result.parseDurationMs} ms</span>
                  </div>
                </div>
                <div className="type-code text-[11px] text-[#757575] bg-white px-3 py-1.5 rounded-lg ring-1 ring-[#EDEDED] shrink-0">
                  SHA-256: {result.sha256.slice(0, 16)}…
                </div>
              </div>

              {/* Tabs */}
              <div className="flex items-center gap-1 overflow-x-auto border-b border-[#EDEDED] pb-px">
                {(
                  [
                    { id: "conversions", label: "Conversions & Downloads" },
                    { id: "source", label: `Source Code (${totalClasses})` },
                    { id: "manifest", label: "Manifest & XML" },
                    { id: "assets", label: `Assets & Files (${result.totalEntries})` },
                    { id: "security", label: `Security & Audit (${result.findings.length})` },
                    { id: "repos", label: "Open-Source RE Repos (4)" },
                  ] as Array<{ id: ActiveTab; label: string }>
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`shrink-0 px-3.5 py-2.5 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
                      activeTab === tab.id
                        ? "border-[#151515] text-[#151515]"
                        : "border-transparent text-[#757575] hover:text-[#151515]"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Active Panel */}
              {activeTab === "conversions" && (
                <ConversionHub
                  result={result}
                  rawApkBytes={rawBytes}
                  onNavigateTab={(t) => setActiveTab(t)}
                />
              )}
              {activeTab === "source" && (
                <SourceExplorer
                  dexFiles={result.dexFiles}
                  packageName={result.manifest.packageName}
                />
              )}
              {activeTab === "manifest" && (
                <ManifestInspector manifest={result.manifest} />
              )}
              {activeTab === "assets" && (
                <AssetsExplorer
                  entries={result.entries}
                  rawApkBytes={rawBytes}
                  resourceTable={result.resourceTable}
                />
              )}
              {activeTab === "security" && <SecurityAuditView result={result} />}
              {activeTab === "repos" && (
                <OpenSourceReposView
                  apkFileName={result.fileName}
                  packageName={result.manifest.packageName}
                />
              )}
            </div>
          )}
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-[#EDEDED] py-5 bg-white">
        <div className="container-7xl flex flex-col sm:flex-row items-center justify-between gap-2 type-body-sm text-[#757575]">
          <span>
            kardengeconvertapk — Client-side APK decompiler, AXML decoder &amp; archive converter.
          </span>
          <span className="type-code">All processing stays in your browser.</span>
        </div>
      </footer>
    </div>
  );
}

export default App;
