import { Cpu, Globe, KeyRound, ShieldAlert } from "lucide-react";
import type { ParsedApkResult } from "../lib/apk/types";

interface SecurityAuditViewProps {
  result: ParsedApkResult;
}

const SEVERITY_STYLE: Record<string, string> = {
  high: "bg-[#FEF2F2] text-[#B91C1C] ring-[#FECACA]",
  medium: "bg-[#FFFBEB] text-[#B45309] ring-[#FDE68A]",
  low: "bg-[#F5F5F5] text-[#525252] ring-[#E5E5E5]",
  info: "bg-[#E5F0FF] text-[#1F78FF] ring-[#BFDBFE]",
};

export function SecurityAuditView({ result }: SecurityAuditViewProps) {
  return (
    <div className="space-y-6">
      {/* Frameworks, Native ABIs & Signing */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl bg-white p-5 ring-1 ring-[#EDEDED] shadow-2xs">
          <div className="flex items-center gap-2 text-sm font-medium text-[#151515]">
            <Cpu className="h-4 w-4 text-[#757575]" />
            Detected Stack &amp; Frameworks
          </div>
          <div className="mt-3 space-y-2">
            {result.frameworks.length === 0 ? (
              <p className="type-body-sm text-[#757575]">Standard Android APK</p>
            ) : (
              result.frameworks.map((fw) => (
                <div
                  key={fw.name}
                  className="rounded-lg bg-[#FAFAFA] p-2.5 ring-1 ring-[#EDEDED]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#151515]">{fw.name}</span>
                    <span className="type-code text-[11px] text-[#1F78FF]">
                      {fw.category}
                    </span>
                  </div>
                  <div className="type-body-sm text-[#757575] mt-0.5">{fw.evidence}</div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-xl bg-white p-5 ring-1 ring-[#EDEDED] shadow-2xs">
          <div className="flex items-center gap-2 text-sm font-medium text-[#151515]">
            <KeyRound className="h-4 w-4 text-[#757575]" />
            APK Signing &amp; ABIs
          </div>
          <div className="mt-3 space-y-2 type-body-sm">
            <div className="flex items-center justify-between py-1 border-b border-[#F5F5F5]">
              <span className="text-[#757575]">v1 JAR Signature</span>
              <span className="type-code text-[#151515]">
                {result.signature.v1Present ? "Present" : "Absent"}
              </span>
            </div>
            <div className="flex items-center justify-between py-1 border-b border-[#F5F5F5]">
              <span className="text-[#757575]">v2 Signature Block</span>
              <span className="type-code text-[#151515]">
                {result.signature.v2BlockDetected ? "Detected" : "Absent"}
              </span>
            </div>
            <div className="flex items-center justify-between py-1 border-b border-[#F5F5F5]">
              <span className="text-[#757575]">v3 Signature Block</span>
              <span className="type-code text-[#151515]">
                {result.signature.v3BlockDetected ? "Detected" : "Absent"}
              </span>
            </div>
            <div className="pt-1">
              <span className="text-[#757575] block mb-1.5">Native CPU ABIs</span>
              {result.nativeAbis.length === 0 ? (
                <span className="type-code text-[#A5A5A5]">Pure Dalvik / No .so libs</span>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {result.nativeAbis.map((abi) => (
                    <span
                      key={abi}
                      className="type-code rounded bg-[#F5F5F5] px-2 py-0.5 text-[#151515]"
                    >
                      {abi}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="rounded-xl bg-white p-5 ring-1 ring-[#EDEDED] shadow-2xs">
          <div className="flex items-center gap-2 text-sm font-medium text-[#151515]">
            <Globe className="h-4 w-4 text-[#757575]" />
            Extracted URLs ({result.extractedUrls.length})
          </div>
          <div className="mt-3 max-h-48 overflow-y-auto space-y-1.5">
            {result.extractedUrls.length === 0 ? (
              <p className="type-body-sm text-[#757575]">
                No HTTP/HTTPS endpoint strings found in DEX tables.
              </p>
            ) : (
              result.extractedUrls.map((url) => (
                <div
                  key={url}
                  className="type-code rounded bg-[#FAFAFA] px-2.5 py-1.5 text-[#151515] ring-1 ring-[#EDEDED] break-all"
                >
                  {url}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Findings */}
      <div className="rounded-xl bg-white p-5 ring-1 ring-[#EDEDED] shadow-2xs">
        <div className="flex items-center gap-2 text-sm font-medium text-[#151515] mb-3">
          <ShieldAlert className="h-4 w-4 text-[#757575]" />
          Static Configuration &amp; Security Findings ({result.findings.length})
        </div>
        {result.findings.length === 0 ? (
          <p className="type-body-sm text-[#757575]">
            No automated configuration risks detected in this APK.
          </p>
        ) : (
          <div className="space-y-2.5">
            {result.findings.map((finding) => (
              <div
                key={finding.id}
                className="rounded-lg bg-[#FAFAFA] p-3.5 ring-1 ring-[#EDEDED]"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`type-code uppercase text-[10px] font-medium px-2 py-0.5 rounded ring-1 ${
                      SEVERITY_STYLE[finding.severity] ?? SEVERITY_STYLE.info
                    }`}
                  >
                    {finding.severity}
                  </span>
                  <span className="text-sm font-medium text-[#151515]">
                    {finding.title}
                  </span>
                </div>
                <p className="mt-1.5 type-body-sm text-[#757575]">
                  {finding.description}
                </p>
                {finding.evidence && (
                  <div className="mt-2 type-code rounded bg-white px-2.5 py-1.5 text-[#151515] ring-1 ring-[#EDEDED] break-all">
                    {finding.evidence}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
