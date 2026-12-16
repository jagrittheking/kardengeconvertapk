import { useState } from "react";
import { Check, Copy, Download } from "lucide-react";

interface CodeViewerProps {
  title: string;
  code: string;
  downloadName?: string;
  maxHeightClass?: string;
}

export function CodeViewer({
  title,
  code,
  downloadName,
  maxHeightClass = "max-h-[540px]",
}: CodeViewerProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    if (!downloadName) return;
    const blob = new Blob([code], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = downloadName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  };

  const lines = code.split("\n");

  return (
    <div className="rounded-xl bg-white ring-1 ring-[#EDEDED] overflow-hidden shadow-2xs">
      <div className="flex items-center justify-between gap-3 border-b border-[#EDEDED] bg-[#FAFAFA] px-3.5 py-2">
        <span className="type-code text-[#151515] truncate">{title}</span>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex h-7 items-center gap-1 rounded-lg bg-white px-2.5 text-xs font-medium text-[#151515] ring-1 ring-[#EDEDED] hover:bg-[#F5F5F5] transition-colors cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#1F78FF]" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-[#757575]" />
                Copy
              </>
            )}
          </button>
          {downloadName && (
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex h-7 items-center gap-1 rounded-lg bg-[#151515] px-2.5 text-xs font-medium text-white hover:bg-[#2a2a2a] transition-colors cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Download
            </button>
          )}
        </div>
      </div>
      <div className={`overflow-auto bg-[#FAFAFA] ${maxHeightClass}`}>
        <pre className="type-code p-3.5 text-[#151515] leading-relaxed">
          {lines.map((line, i) => (
            <div key={i} className="table-row">
              <span className="table-cell select-none pr-4 text-right text-[#A5A5A5] w-10">
                {i + 1}
              </span>
              <span className="table-cell whitespace-pre">{line}</span>
            </div>
          ))}
        </pre>
      </div>
    </div>
  );
}
