import { useState } from "react";
import {
  Archive,
  Code2,
  Download,
  FileCode2,
  FileJson,
  FolderOpen,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import {
  buildJsonReport,
  buildMarkdownReport,
  exportAssetsAndResZip,
  exportCleanZip,
  exportDexSmaliZip,
  exportOpenSourceZip,
  triggerBlobDownload,
} from "../lib/apk/converters";
import type { NativeDecompileResult } from "../lib/apk/nativeEngine";
import type { ConversionTarget, ParsedApkResult } from "../lib/apk/types";

interface ConversionHubProps {
  result: ParsedApkResult;
  rawApkBytes: Uint8Array;
  nativeResult: NativeDecompileResult | null;
  engineBaseUrl: string;
  onNavigateTab: (tab: "source" | "manifest" | "assets" | "security") => void;
}

export function ConversionHub({
  result,
  rawApkBytes,
  nativeResult,
  engineBaseUrl,
  onNavigateTab,
}: ConversionHubProps) {
  const [busyKey, setBusyKey] = useState<ConversionTarget | null>(null);

  const baseName = result.fileName.replace(/\.apk$/i, "") || "app";
  const totalClasses = result.dexFiles.reduce((acc, d) => acc + d.classCount, 0);
  const resourceCount = result.entries.filter(
    (e) => !e.isDirectory && (e.category === "resources" || e.category === "assets"),
  ).length;

  const runDownload = async (key: ConversionTarget, fn: () => Promise<void> | void) => {
    setBusyKey(key);
    try {
      await fn();
    } finally {
      setBusyKey(null);
    }
  };

  const cards: Array<{
    key: ConversionTarget;
    title: string;
    outputExt: string;
    description: string;
    meta: string;
    icon: typeof Code2;
    primary?: boolean;
    inspectTab?: "source" | "manifest" | "assets" | "security";
    actionLabel: string;
    onDownload: () => Promise<void> | void;
  }> = [
    {
      key: "open-source",
      title: "Open-Source Gradle Project",
      outputExt: ".zip",
      description:
        "Complete Android Studio-ready source tree: decompiled Java, Smali bytecode, decoded AndroidManifest.xml, res/, assets/, and Gradle KTS.",
      meta: `${totalClasses} classes · ${result.dexFiles.length} DEX`,
      icon: Code2,
      primary: true,
      inspectTab: "source",
      actionLabel: "Download Source (.zip)",
      onDownload: async () => {
        const blob = await exportOpenSourceZip(result, rawApkBytes);
        triggerBlobDownload(blob, `${baseName}-open-source.zip`);
      },
    },
    {
      key: "dex-smali",
      title: "DEX -> Java & Smali Bundle",
      outputExt: ".zip",
      description:
        "Extracted raw classes*.dex files paired with disassembled .smali and Java class reconstructions for offline inspection.",
      meta: `${result.dexFiles.reduce((a, d) => a + d.methodCount, 0)} methods`,
      icon: FileCode2,
      inspectTab: "source",
      actionLabel: "Download DEX/Smali (.zip)",
      onDownload: async () => {
        const blob = await exportDexSmaliZip(result, rawApkBytes);
        triggerBlobDownload(blob, `${baseName}-dex-smali.zip`);
      },
    },
    {
      key: "manifest",
      title: "Decoded AndroidManifest.xml",
      outputExt: ".xml",
      description:
        "Binary AXML converted to clean UTF-8 XML with resolved resource IDs, permissions, intent filters, and deep links.",
      meta: `${result.manifest.permissions.length} permissions · ${result.manifest.components.length} components`,
      icon: FileJson,
      inspectTab: "manifest",
      actionLabel: "Download Manifest (.xml)",
      onDownload: () => {
        const blob = new Blob([result.manifest.rawXml], {
          type: "application/xml;charset=utf-8",
        });
        triggerBlobDownload(blob, `${baseName}-AndroidManifest.xml`);
      },
    },
    {
      key: "assets-res",
      title: "Resources & Assets Extractor",
      outputExt: ".zip",
      description:
        "All drawables, app icons, decoded XML layouts, fonts, assets/, and parsed resources.arsc string table summary.",
      meta: `${resourceCount} resource/asset files`,
      icon: FolderOpen,
      inspectTab: "assets",
      actionLabel: "Download Assets (.zip)",
      onDownload: async () => {
        const blob = await exportAssetsAndResZip(result, rawApkBytes);
        triggerBlobDownload(blob, `${baseName}-assets-res.zip`);
      },
    },
    {
      key: "security-report",
      title: "Security & Architecture Audit",
      outputExt: ".md / .json",
      description:
        "Framework detection, signing v1/v2/v3 status, dangerous permissions, exported component checks, and extracted URLs.",
      meta: `${result.findings.length} findings · ${result.extractedUrls.length} URLs`,
      icon: ShieldCheck,
      inspectTab: "security",
      actionLabel: "Download Report (.md)",
      onDownload: () => {
        const md = buildMarkdownReport(result);
        triggerBlobDownload(
          new Blob([md], { type: "text/markdown;charset=utf-8" }),
          `${baseName}-audit-report.md`,
        );
      },
    },
    {
      key: "clean-zip",
      title: "Standard ZIP Repackage",
      outputExt: ".zip",
      description:
        "Convert the .apk container directly into a standard .zip archive so any OS or tool can open its contents natively.",
      meta: `${result.totalEntries} total files`,
      icon: Archive,
      actionLabel: "Download Archive (.zip)",
      onDownload: async () => {
        const blob = await exportCleanZip(rawApkBytes);
        triggerBlobDownload(blob, `${baseName}.zip`);
      },
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="type-h2 text-[#151515]">Conversion Outputs</h2>
          <p className="type-body-md text-[#757575] mt-0.5">
            Every target is generated locally in your browser and ready for immediate download.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            const json = buildJsonReport(result);
            triggerBlobDownload(
              new Blob([json], { type: "application/json;charset=utf-8" }),
              `${baseName}-metadata.json`,
            );
          }}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white px-3 text-xs font-medium text-[#151515] ring-1 ring-[#EDEDED] hover:bg-[#F5F5F5] transition-colors cursor-pointer self-start sm:self-auto"
        >
          <Download className="h-3.5 w-3.5 text-[#757575]" />
          Export Full JSON Metadata
        </button>
      </div>

      {nativeResult && (
        <div className="rounded-xl bg-[#E5F0FF]/45 p-4 ring-1 ring-[#BFDBFE] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="text-xs font-semibold text-[#151515]">
              Native JADX &amp; Apktool Output Ready
            </div>
            <p className="type-body-sm text-[#757575] mt-0.5">
              Generated directly by compiled <code>repos/jadx</code> ({nativeResult.jadx?.javaCount ?? 0} .java files) and <code>repos/apktool</code> ({nativeResult.apktool?.smaliCount ?? 0} .smali files).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={`${engineBaseUrl}/api/bundle/${nativeResult.jobId}?type=jadx`}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#151515] px-3 text-xs font-medium text-white hover:bg-[#2a2a2a]"
            >
              <Download className="h-3.5 w-3.5" />
              JADX Source (.zip)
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
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map((card) => {
          const Icon = card.icon;
          const isBusy = busyKey === card.key;
          return (
            <div
              key={card.key}
              className="flex flex-col justify-between rounded-xl bg-white p-5 ring-1 ring-[#EDEDED] shadow-2xs hover:ring-[#D4D4D4] transition-all"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#F5F5F5] text-[#151515]">
                    <Icon className="h-4.5 w-4.5" />
                  </div>
                  <span className="type-code rounded-md bg-[#F5F5F5] px-2 py-0.5 text-[#757575]">
                    {card.outputExt}
                  </span>
                </div>
                <h3 className="mt-3.5 text-sm font-medium text-[#151515]">
                  {card.title}
                </h3>
                <p className="mt-1.5 type-body-sm text-[#757575] leading-relaxed">
                  {card.description}
                </p>
              </div>

              <div className="mt-5 pt-3.5 border-t border-[#EDEDED] flex flex-col gap-2.5">
                <div className="type-code text-[#757575]">{card.meta}</div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => runDownload(card.key, card.onDownload)}
                    className={`flex-1 inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors cursor-pointer disabled:opacity-60 ${
                      card.primary
                        ? "bg-[#151515] text-white hover:bg-[#2a2a2a]"
                        : "bg-[#F5F5F5] text-[#151515] hover:bg-[#EAEAEA]"
                    }`}
                  >
                    {isBusy ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Building...
                      </>
                    ) : (
                      <>
                        <Download className="h-3.5 w-3.5" />
                        {card.actionLabel}
                      </>
                    )}
                  </button>
                  {card.inspectTab && (
                    <button
                      type="button"
                      onClick={() => onNavigateTab(card.inspectTab!)}
                      className="inline-flex h-8 items-center justify-center rounded-lg bg-white px-2.5 text-xs font-medium text-[#757575] ring-1 ring-[#EDEDED] hover:text-[#151515] hover:bg-[#FAFAFA] transition-colors cursor-pointer"
                    >
                      Inspect
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
