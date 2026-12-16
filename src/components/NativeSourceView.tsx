import { useMemo, useState } from "react";
import { CheckCircle2, Cpu, Download, FileCode2, Search, Terminal, Zap } from "lucide-react";
import type { NativeDecompileResult } from "../lib/apk/nativeEngine";
import { CodeViewer } from "./CodeViewer";

interface NativeSourceViewProps {
  nativeResult: NativeDecompileResult;
  engineBaseUrl: string;
}

export function NativeSourceView({
  nativeResult,
  engineBaseUrl,
}: NativeSourceViewProps) {
  const [mode, setMode] = useState<"java" | "smali" | "ghidra" | "frida" | "logs">("java");
  const [query, setQuery] = useState("");
  const [selectedPath, setSelectedPath] = useState<string | null>(null);

  const activeList = useMemo(() => {
    const raw = mode === "java" ? nativeResult.javaFiles : nativeResult.smaliFiles;
    const q = query.trim().toLowerCase();
    if (!q) return raw;
    return raw.filter((f) => f.path.toLowerCase().includes(q));
  }, [mode, nativeResult.javaFiles, nativeResult.smaliFiles, query]);

  const selectedFile = useMemo(() => {
    if (activeList.length === 0) return null;
    if (selectedPath) {
      const found = activeList.find((f) => f.path === selectedPath);
      if (found) return found;
    }
    return activeList[0];
  }, [activeList, selectedPath]);

  const combinedLogs = [
    nativeResult.jadx
      ? `=== JADX Engine (exit ${nativeResult.jadx.code}, ${nativeResult.jadx.durationMs} ms, ${nativeResult.jadx.javaCount ?? 0} Java files) ===\n${nativeResult.jadx.stdout}\n${nativeResult.jadx.stderr}`
      : "",
    nativeResult.apktool
      ? `=== Apktool Engine (exit ${nativeResult.apktool.code}, ${nativeResult.apktool.durationMs} ms, ${nativeResult.apktool.smaliCount ?? 0} Smali files) ===\n${nativeResult.apktool.stdout}\n${nativeResult.apktool.stderr}`
      : "",
    `=== Ghidra Native/ELF Engine (${nativeResult.ghidraNative.durationMs} ms, ${nativeResult.ghidraNative.libraryCount} .so libs) ===\n${nativeResult.ghidraNative.reportText}`,
    `=== Frida Engine (v${nativeResult.frida.version || "—"}, ${nativeResult.frida.durationMs} ms) ===\nDevices:\n${nativeResult.frida.devicesOutput}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  return (
    <div className="space-y-4">
      {/* Banner + Native bundle downloads */}
      <div className="rounded-xl bg-[#FAFAFA] p-4 ring-1 ring-[#EDEDED] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-[#E5F0FF] px-2.5 py-1 font-medium text-[#1F78FF]">
            <CheckCircle2 className="h-3.5 w-3.5" />
            4-Engine Decode Complete
          </span>
          {nativeResult.jadx && (
            <span className="type-code text-[#757575]">
              JADX: {nativeResult.jadx.javaCount ?? 0} .java
            </span>
          )}
          {nativeResult.apktool && (
            <span className="type-code text-[#757575]">
              Apktool: {nativeResult.apktool.smaliCount ?? 0} .smali
            </span>
          )}
          <span className="type-code text-[#757575]">
            Ghidra: {nativeResult.ghidraNative.libraryCount} .so
          </span>
          <span className="type-code text-[#757575]">
            Frida: {nativeResult.frida.targetClasses.length} hooks
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`${engineBaseUrl}/api/bundle/${nativeResult.jobId}?type=jadx`}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#151515] px-3 text-xs font-medium text-white hover:bg-[#2a2a2a]"
          >
            <Download className="h-3.5 w-3.5" />
            JADX Java (.zip)
          </a>
          <a
            href={`${engineBaseUrl}/api/bundle/${nativeResult.jobId}?type=apktool`}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white px-3 text-xs font-medium text-[#151515] ring-1 ring-[#EDEDED] hover:bg-[#F5F5F5]"
          >
            <Download className="h-3.5 w-3.5" />
            Apktool Smali/Res (.zip)
          </a>
          <a
            href={`${engineBaseUrl}/api/bundle/${nativeResult.jobId}?type=combined`}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white px-3 text-xs font-medium text-[#151515] ring-1 ring-[#EDEDED] hover:bg-[#F5F5F5]"
          >
            <Download className="h-3.5 w-3.5" />
            Combined (.zip)
          </a>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#F5F5F5] p-1 w-fit">
        <button
          type="button"
          onClick={() => {
            setMode("java");
            setSelectedPath(null);
          }}
          className={`h-7 rounded-md px-3 text-xs font-medium transition-colors cursor-pointer ${
            mode === "java"
              ? "bg-white text-[#151515] shadow-2xs"
              : "text-[#757575] hover:text-[#151515]"
          }`}
        >
          JADX Java ({nativeResult.javaFiles.length})
        </button>
        <button
          type="button"
          onClick={() => {
            setMode("smali");
            setSelectedPath(null);
          }}
          className={`h-7 rounded-md px-3 text-xs font-medium transition-colors cursor-pointer ${
            mode === "smali"
              ? "bg-white text-[#151515] shadow-2xs"
              : "text-[#757575] hover:text-[#151515]"
          }`}
        >
          Apktool Smali ({nativeResult.smaliFiles.length})
        </button>
        <button
          type="button"
          onClick={() => setMode("ghidra")}
          className={`inline-flex items-center gap-1 h-7 rounded-md px-3 text-xs font-medium transition-colors cursor-pointer ${
            mode === "ghidra"
              ? "bg-white text-[#151515] shadow-2xs"
              : "text-[#757575] hover:text-[#151515]"
          }`}
        >
          <Cpu className="h-3.5 w-3.5" />
          Ghidra Native ({nativeResult.ghidraNative.libraryCount})
        </button>
        <button
          type="button"
          onClick={() => setMode("frida")}
          className={`inline-flex items-center gap-1 h-7 rounded-md px-3 text-xs font-medium transition-colors cursor-pointer ${
            mode === "frida"
              ? "bg-white text-[#151515] shadow-2xs"
              : "text-[#757575] hover:text-[#151515]"
          }`}
        >
          <Zap className="h-3.5 w-3.5" />
          Frida Hooks ({nativeResult.frida.targetClasses.length})
        </button>
        <button
          type="button"
          onClick={() => setMode("logs")}
          className={`inline-flex items-center gap-1 h-7 rounded-md px-3 text-xs font-medium transition-colors cursor-pointer ${
            mode === "logs"
              ? "bg-white text-[#151515] shadow-2xs"
              : "text-[#757575] hover:text-[#151515]"
          }`}
        >
          <Terminal className="h-3.5 w-3.5" />
          Engine Logs
        </button>
      </div>

      {mode === "logs" ? (
        <CodeViewer
          title="4-Engine Execution Logs (JADX + Apktool + Ghidra + Frida)"
          code={combinedLogs || "No log output."}
          downloadName="decompile-logs.txt"
          maxHeightClass="max-h-[560px]"
        />
      ) : mode === "ghidra" ? (
        <CodeViewer
          title={`Ghidra Processor & Native ELF Report (${nativeResult.ghidraNative.processorSpecs.join(", ")})`}
          code={nativeResult.ghidraNative.reportText}
          downloadName="ghidra-native-report.txt"
          maxHeightClass="max-h-[560px]"
        />
      ) : mode === "frida" ? (
        <div className="space-y-3">
          <div className="rounded-xl bg-[#FAFAFA] p-3.5 ring-1 ring-[#EDEDED] flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="type-code text-[#151515]">
              Frida CLI v{nativeResult.frida.version || "installed"} · Run: {nativeResult.frida.traceCommand}
            </span>
            <span className="type-code text-[#757575]">
              {nativeResult.frida.devicesOutput.split("\n")[0]}
            </span>
          </div>
          <CodeViewer
            title="frida-inspect.js (Generated from JADX & Ghidra Decoded Targets)"
            code={nativeResult.frida.hookScript}
            downloadName="frida-inspect.js"
            maxHeightClass="max-h-[520px]"
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4 rounded-xl bg-white ring-1 ring-[#EDEDED] overflow-hidden flex flex-col max-h-[600px]">
            <div className="p-3 border-b border-[#EDEDED] bg-[#FAFAFA]">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-[#A5A5A5] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={`Filter ${mode} files...`}
                  className="w-full h-8 rounded-lg bg-white pl-8 pr-3 text-xs text-[#151515] ring-1 ring-[#EDEDED] placeholder:text-[#A5A5A5] focus:outline-none focus:ring-[#1F78FF]"
                />
              </div>
            </div>
            <div className="overflow-y-auto divide-y divide-[#F5F5F5] flex-1">
              {activeList.length === 0 ? (
                <div className="p-6 text-center type-body-sm text-[#757575]">
                  No {mode} files match "{query}".
                </div>
              ) : (
                activeList.map((f) => (
                  <button
                    key={f.path}
                    type="button"
                    onClick={() => setSelectedPath(f.path)}
                    className={`w-full text-left px-3.5 py-2 flex items-center gap-2 transition-colors cursor-pointer ${
                      selectedFile?.path === f.path
                        ? "bg-[#E5F0FF]/60"
                        : "hover:bg-[#FAFAFA]"
                    }`}
                  >
                    <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[#1F78FF]" />
                    <span className="type-code text-[#151515] truncate" title={f.path}>
                      {f.path}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="lg:col-span-8">
            {selectedFile ? (
              <CodeViewer
                title={selectedFile.path}
                code={selectedFile.content}
                downloadName={selectedFile.path.split("/").pop() || "source.txt"}
                maxHeightClass="max-h-[600px]"
              />
            ) : (
              <div className="rounded-xl bg-white p-8 ring-1 ring-[#EDEDED] text-center type-body-md text-[#757575]">
                Select a file to inspect its decompiled source.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
