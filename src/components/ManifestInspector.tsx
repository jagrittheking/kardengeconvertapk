import type { ManifestMetadata } from "../lib/apk/types";
import { CodeViewer } from "./CodeViewer";

interface ManifestInspectorProps {
  manifest: ManifestMetadata;
}

export function ManifestInspector({ manifest }: ManifestInspectorProps) {
  return (
    <div className="space-y-6">
      {/* Metadata cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: "Package", value: manifest.packageName },
          { label: "Version Name", value: manifest.versionName },
          { label: "Version Code", value: manifest.versionCode },
          { label: "Min SDK", value: manifest.minSdkVersion },
          { label: "Target SDK", value: manifest.targetSdkVersion },
          { label: "Debuggable", value: manifest.debuggable ? "true" : "false" },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-xl bg-white p-3.5 ring-1 ring-[#EDEDED] shadow-2xs"
          >
            <div className="type-body-sm text-[#757575]">{item.label}</div>
            <div className="mt-1 type-code font-medium text-[#151515] truncate" title={item.value}>
              {item.value}
            </div>
          </div>
        ))}
      </div>

      {/* Permissions & Components */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl bg-white p-5 ring-1 ring-[#EDEDED] shadow-2xs">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-medium text-[#151515]">
              Declared Permissions ({manifest.permissions.length})
            </h3>
          </div>
          {manifest.permissions.length === 0 ? (
            <p className="type-body-sm text-[#757575]">No permissions declared.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5 max-h-56 overflow-y-auto">
              {manifest.permissions.map((perm) => (
                <span
                  key={perm}
                  className="type-code rounded-md bg-[#F5F5F5] px-2 py-1 text-[#151515] break-all"
                >
                  {perm}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl bg-white p-5 ring-1 ring-[#EDEDED] shadow-2xs">
          <h3 className="text-sm font-medium text-[#151515] mb-3">
            App Components ({manifest.components.length})
          </h3>
          {manifest.components.length === 0 ? (
            <p className="type-body-sm text-[#757575]">No activities, services, or receivers parsed.</p>
          ) : (
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {manifest.components.map((comp, idx) => (
                <div
                  key={`${comp.type}-${comp.name}-${idx}`}
                  className="rounded-lg bg-[#FAFAFA] p-2.5 ring-1 ring-[#EDEDED]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="type-code font-medium text-[#151515] truncate">
                      {comp.name}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="type-code rounded bg-white px-1.5 py-0.5 text-[#757575] ring-1 ring-[#EDEDED]">
                        {comp.type}
                      </span>
                      {comp.exported && (
                        <span
                          className={`type-code rounded px-1.5 py-0.5 ${
                            comp.exported === "true"
                              ? "bg-[#E5F0FF] text-[#1F78FF]"
                              : "bg-[#F5F5F5] text-[#757575]"
                          }`}
                        >
                          exported={comp.exported}
                        </span>
                      )}
                    </div>
                  </div>
                  {(comp.actions.length > 0 || comp.schemes.length > 0) && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {comp.actions.map((a) => (
                        <span key={a} className="type-code text-[11px] text-[#757575]">
                          {a}
                        </span>
                      ))}
                      {comp.schemes.map((s) => (
                        <span key={s} className="type-code text-[11px] text-[#1F78FF]">
                          {s}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Decoded XML */}
      <CodeViewer
        title="AndroidManifest.xml (Decoded from Binary AXML)"
        code={manifest.rawXml}
        downloadName="AndroidManifest.xml"
        maxHeightClass="max-h-[520px]"
      />
    </div>
  );
}
