import { useMemo, useState } from "react";
import { FileCode2, Search } from "lucide-react";
import type { DexClassInfo, DexFileSummary } from "../lib/apk/types";
import { CodeViewer } from "./CodeViewer";

interface SourceExplorerProps {
  dexFiles: DexFileSummary[];
  packageName: string;
}

export function SourceExplorer({ dexFiles, packageName }: SourceExplorerProps) {
  const [selectedDexIdx, setSelectedDexIdx] = useState(0);
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"java" | "smali">("java");
  const [onlyAppPkg, setOnlyAppPkg] = useState(false);

  const activeDex = dexFiles[selectedDexIdx] ?? dexFiles[0];

  const filteredClasses = useMemo(() => {
    if (!activeDex) return [];
    const q = query.trim().toLowerCase();
    const pkgPrefix = packageName.split(".").slice(0, 2).join(".");
    return activeDex.classes.filter((cls) => {
      if (onlyAppPkg && pkgPrefix && !cls.javaName.startsWith(pkgPrefix)) {
        return false;
      }
      if (!q) return true;
      return (
        cls.javaName.toLowerCase().includes(q) ||
        cls.methods.some((m) => m.name.toLowerCase().includes(q))
      );
    });
  }, [activeDex, onlyAppPkg, packageName, query]);

  const [selectedClassName, setSelectedClassName] = useState<string | null>(null);

  const selectedClass: DexClassInfo | undefined = useMemo(() => {
    if (filteredClasses.length === 0) return undefined;
    if (selectedClassName) {
      const found = filteredClasses.find((c) => c.javaName === selectedClassName);
      if (found) return found;
    }
    return filteredClasses[0];
  }, [filteredClasses, selectedClassName]);

  if (dexFiles.length === 0) {
    return (
      <div className="rounded-xl bg-white p-8 ring-1 ring-[#EDEDED] text-center">
        <p className="type-body-md text-[#757575]">
          No Dalvik <code>classes*.dex</code> bytecode files were found in this APK.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* DEX File selector & stats */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-4 ring-1 ring-[#EDEDED]">
        <div className="flex flex-wrap items-center gap-2">
          {dexFiles.map((dex, idx) => (
            <button
              key={dex.fileName}
              type="button"
              onClick={() => {
                setSelectedDexIdx(idx);
                setSelectedClassName(null);
              }}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors cursor-pointer ${
                idx === selectedDexIdx
                  ? "bg-[#151515] text-white"
                  : "bg-[#F5F5F5] text-[#151515] hover:bg-[#EAEAEA]"
              }`}
            >
              <FileCode2 className="h-3.5 w-3.5" />
              {dex.fileName}
              <span className="opacity-70">({dex.classCount})</span>
            </button>
          ))}
        </div>

        {activeDex && (
          <div className="flex flex-wrap items-center gap-4 type-code text-[#757575]">
            <span>DEX v{activeDex.version}</span>
            <span>{activeDex.stringCount.toLocaleString()} strings</span>
            <span>{activeDex.methodCount.toLocaleString()} methods</span>
            <span>{activeDex.fieldCount.toLocaleString()} fields</span>
          </div>
        )}
      </div>

      {/* Split explorer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Class list */}
        <div className="lg:col-span-4 rounded-xl bg-white ring-1 ring-[#EDEDED] overflow-hidden flex flex-col max-h-[620px]">
          <div className="p-3 border-b border-[#EDEDED] space-y-2.5 bg-[#FAFAFA]">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-[#A5A5A5] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter classes or methods..."
                className="w-full h-8 rounded-lg bg-white pl-8 pr-3 text-xs text-[#151515] ring-1 ring-[#EDEDED] placeholder:text-[#A5A5A5] focus:outline-none focus:ring-[#1F78FF]"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-[#757575] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyAppPkg}
                onChange={(e) => setOnlyAppPkg(e.target.checked)}
                className="rounded border-[#D4D4D4]"
              />
              App package only ({packageName.split(".").slice(0, 2).join(".")}.*)
            </label>
          </div>

          <div className="overflow-y-auto divide-y divide-[#F5F5F5] flex-1">
            {filteredClasses.length === 0 ? (
              <div className="p-6 text-center type-body-sm text-[#757575]">
                No classes match "{query}".
              </div>
            ) : (
              filteredClasses.slice(0, 300).map((cls) => {
                const isSelected = selectedClass?.javaName === cls.javaName;
                return (
                  <button
                    key={cls.descriptor}
                    type="button"
                    onClick={() => setSelectedClassName(cls.javaName)}
                    className={`w-full text-left px-3.5 py-2.5 transition-colors cursor-pointer ${
                      isSelected ? "bg-[#E5F0FF]/60" : "hover:bg-[#FAFAFA]"
                    }`}
                  >
                    <div className="type-code font-medium text-[#151515] truncate">
                      {cls.simpleName}
                    </div>
                    <div className="type-body-sm text-[#757575] truncate">
                      {cls.packageName || "(default package)"} · {cls.methods.length}m /{" "}
                      {cls.fields.length}f
                    </div>
                  </button>
                );
              })
            )}
          </div>
          {filteredClasses.length > 300 && (
            <div className="px-3 py-2 border-t border-[#EDEDED] bg-[#FAFAFA] type-body-sm text-[#757575]">
              Showing first 300 of {filteredClasses.length} classes. Filter to narrow down.
            </div>
          )}
        </div>

        {/* Code view */}
        <div className="lg:col-span-8 space-y-3">
          {selectedClass ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 rounded-lg bg-[#F5F5F5] p-1">
                  <button
                    type="button"
                    onClick={() => setMode("java")}
                    className={`h-7 rounded-md px-3 text-xs font-medium transition-colors cursor-pointer ${
                      mode === "java"
                        ? "bg-white text-[#151515] shadow-2xs"
                        : "text-[#757575] hover:text-[#151515]"
                    }`}
                  >
                    Java Reconstruction
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("smali")}
                    className={`h-7 rounded-md px-3 text-xs font-medium transition-colors cursor-pointer ${
                      mode === "smali"
                        ? "bg-white text-[#151515] shadow-2xs"
                        : "text-[#757575] hover:text-[#151515]"
                    }`}
                  >
                    Dalvik Smali
                  </button>
                </div>
                <span className="type-code text-[#757575]">
                  {selectedClass.sourceFile ? `Source: ${selectedClass.sourceFile}` : selectedClass.descriptor}
                </span>
              </div>

              <CodeViewer
                title={
                  mode === "java"
                    ? `${selectedClass.javaName.replace(/\./g, "/")}.java`
                    : `${selectedClass.javaName.replace(/\./g, "/")}.smali`
                }
                code={mode === "java" ? selectedClass.javaCode : selectedClass.smaliCode}
                downloadName={`${selectedClass.simpleName}.${mode}`}
                maxHeightClass="max-h-[560px]"
              />
            </>
          ) : (
            <div className="rounded-xl bg-white p-8 ring-1 ring-[#EDEDED] text-center type-body-md text-[#757575]">
              Select a class on the left to inspect its reconstructed Java and Dalvik Smali code.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
