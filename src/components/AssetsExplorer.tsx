import { useMemo, useState } from "react";
import JSZip from "jszip";
import { Download, FileText, Image as ImageIcon, Search } from "lucide-react";
import { triggerBlobDownload } from "../lib/apk/converters";
import type { ApkFileEntry, ResourceTableSummary } from "../lib/apk/types";
import { CodeViewer } from "./CodeViewer";

interface AssetsExplorerProps {
  entries: ApkFileEntry[];
  rawApkBytes: Uint8Array;
  resourceTable: ResourceTableSummary | null;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function AssetsExplorer({
  entries,
  rawApkBytes,
  resourceTable,
}: AssetsExplorerProps) {
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [selectedPath, setSelectedPath] = useState<string | null>(null);

  const files = useMemo(
    () => entries.filter((e) => !e.isDirectory),
    [entries],
  );

  const filteredFiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return files.filter((f) => {
      if (categoryFilter !== "all" && f.category !== categoryFilter) return false;
      if (q && !f.path.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [files, categoryFilter, search]);

  const imageFiles = useMemo(
    () => files.filter((f) => f.previewUrl),
    [files],
  );

  const selectedEntry = useMemo(
    () => files.find((f) => f.path === selectedPath) ?? filteredFiles[0],
    [files, filteredFiles, selectedPath],
  );

  const downloadSingleEntry = async (entry: ApkFileEntry) => {
    const fileName = entry.path.split("/").pop() || "file.bin";
    if (entry.decodedText) {
      triggerBlobDownload(
        new Blob([entry.decodedText], { type: "text/plain;charset=utf-8" }),
        fileName,
      );
      return;
    }
    if (entry.bytes) {
      triggerBlobDownload(
        new Blob([entry.bytes.slice().buffer], { type: entry.mimeType }),
        fileName,
      );
      return;
    }
    const zip = await JSZip.loadAsync(rawApkBytes);
    const f = zip.file(entry.path);
    if (f) {
      const data = await f.async("uint8array");
      triggerBlobDownload(
        new Blob([data.slice().buffer], { type: entry.mimeType }),
        fileName,
      );
    }
  };

  const categories = [
    { id: "all", label: `All (${files.length})` },
    { id: "resources", label: "res/" },
    { id: "assets", label: "assets/" },
    { id: "native", label: "lib/ (.so)" },
    { id: "dex", label: "DEX" },
    { id: "signature", label: "META-INF" },
  ];

  return (
    <div className="space-y-6">
      {/* Image & icon gallery if available */}
      {imageFiles.length > 0 && (
        <div className="rounded-xl bg-white p-5 ring-1 ring-[#EDEDED] shadow-2xs">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-medium text-[#151515] flex items-center gap-2">
              <ImageIcon className="h-4 w-4 text-[#757575]" />
              Extracted Drawables &amp; Icons ({imageFiles.length})
            </h3>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-10 gap-2.5 max-h-52 overflow-y-auto p-0.5">
            {imageFiles.slice(0, 60).map((img) => (
              <button
                key={img.path}
                type="button"
                onClick={() => setSelectedPath(img.path)}
                title={img.path}
                className={`group flex flex-col items-center rounded-lg p-2 ring-1 transition-all cursor-pointer ${
                  selectedEntry?.path === img.path
                    ? "bg-[#E5F0FF]/50 ring-[#1F78FF]"
                    : "bg-[#FAFAFA] ring-[#EDEDED] hover:bg-[#F5F5F5]"
                }`}
              >
                <img
                  src={img.previewUrl}
                  alt={img.path}
                  className="h-10 w-10 object-contain"
                />
                <span className="mt-1.5 w-full truncate text-center type-code text-[10px] text-[#757575]">
                  {img.path.split("/").pop()}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Archive tree & preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 rounded-xl bg-white ring-1 ring-[#EDEDED] overflow-hidden flex flex-col max-h-[580px]">
          <div className="p-3 border-b border-[#EDEDED] bg-[#FAFAFA] space-y-2.5">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-[#A5A5A5] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search file paths..."
                className="w-full h-8 rounded-lg bg-white pl-8 pr-3 text-xs text-[#151515] ring-1 ring-[#EDEDED] placeholder:text-[#A5A5A5] focus:outline-none focus:ring-[#1F78FF]"
              />
            </div>
            <div className="flex flex-wrap gap-1">
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`h-6 rounded-md px-2 text-[11px] font-medium transition-colors cursor-pointer ${
                    categoryFilter === cat.id
                      ? "bg-[#151515] text-white"
                      : "bg-white text-[#757575] ring-1 ring-[#EDEDED] hover:text-[#151515]"
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-y-auto divide-y divide-[#F5F5F5] flex-1">
            {filteredFiles.slice(0, 400).map((f) => {
              const isSelected = selectedEntry?.path === f.path;
              return (
                <div
                  key={f.path}
                  className={`flex items-center justify-between gap-2 px-3.5 py-2 transition-colors ${
                    isSelected ? "bg-[#E5F0FF]/60" : "hover:bg-[#FAFAFA]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedPath(f.path)}
                    className="flex-1 text-left min-w-0 cursor-pointer"
                  >
                    <div className="type-code text-[#151515] truncate">{f.path}</div>
                    <div className="type-body-sm text-[#757575]">
                      {formatBytes(f.size)} · {f.category}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadSingleEntry(f)}
                    title={`Download ${f.path}`}
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#757575] hover:bg-[#EAEAEA] hover:text-[#151515] transition-colors cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-7 space-y-4">
          {selectedEntry ? (
            selectedEntry.decodedText ? (
              <CodeViewer
                title={selectedEntry.path}
                code={selectedEntry.decodedText}
                downloadName={selectedEntry.path.split("/").pop() || "file.txt"}
                maxHeightClass="max-h-[520px]"
              />
            ) : selectedEntry.previewUrl ? (
              <div className="rounded-xl bg-white p-6 ring-1 ring-[#EDEDED] flex flex-col items-center justify-center gap-4 min-h-[320px]">
                <img
                  src={selectedEntry.previewUrl}
                  alt={selectedEntry.path}
                  className="max-h-64 max-w-full object-contain rounded-lg bg-[#FAFAFA] p-4 ring-1 ring-[#EDEDED]"
                />
                <div className="text-center">
                  <div className="type-code text-[#151515]">{selectedEntry.path}</div>
                  <div className="type-body-sm text-[#757575] mt-0.5">
                    {selectedEntry.mimeType} · {formatBytes(selectedEntry.size)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => downloadSingleEntry(selectedEntry)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#151515] px-3 text-xs font-medium text-white hover:bg-[#2a2a2a] cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Asset
                </button>
              </div>
            ) : (
              <div className="rounded-xl bg-white p-8 ring-1 ring-[#EDEDED] flex flex-col items-center justify-center gap-3 min-h-[300px] text-center">
                <FileText className="h-8 w-8 text-[#A5A5A5]" />
                <div className="type-code text-[#151515] break-all">{selectedEntry.path}</div>
                <p className="type-body-sm text-[#757575]">
                  Binary file ({selectedEntry.mimeType}, {formatBytes(selectedEntry.size)}).
                </p>
                <button
                  type="button"
                  onClick={() => downloadSingleEntry(selectedEntry)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#151515] px-3 text-xs font-medium text-white hover:bg-[#2a2a2a] cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Raw File
                </button>
              </div>
            )
          ) : null}

          {resourceTable && resourceTable.sampleStrings.length > 0 && (
            <div className="rounded-xl bg-white p-4 ring-1 ring-[#EDEDED]">
              <div className="text-xs font-medium text-[#151515] mb-2">
                resources.arsc Global String Pool ({resourceTable.stringPoolCount.toLocaleString()} strings)
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
                {resourceTable.sampleStrings.slice(0, 40).map((s, idx) => (
                  <span
                    key={idx}
                    className="type-code rounded bg-[#F5F5F5] px-2 py-0.5 text-[#151515] max-w-xs truncate"
                  >
                    {s}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
