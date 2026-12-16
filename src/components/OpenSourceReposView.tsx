import { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Download,
  ExternalLink,
  FileCode2,
  FolderGit2,
  Loader2,
  Search,
  Terminal,
} from "lucide-react";
import { OPEN_SOURCE_REPOS, type RepoConfig } from "../data/openSourceRepos";
import { triggerBlobDownload } from "../lib/apk/converters";
import { CodeViewer } from "./CodeViewer";

interface OpenSourceReposViewProps {
  apkFileName?: string;
  packageName?: string;
}

type RepoIndexMap = Record<string, string[]>;

export function OpenSourceReposView({
  apkFileName = "sample.apk",
  packageName = "dev.kardenge.sampleapp",
}: OpenSourceReposViewProps) {
  const [selectedRepoId, setSelectedRepoId] = useState<RepoConfig["id"]>("jadx");
  const [repoIndex, setRepoIndex] = useState<RepoIndexMap>({});
  const [indexLoading, setIndexLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedPath, setSelectedPath] = useState<string>("README.md");

  const [fileCache, setFileCache] = useState<Record<string, string>>({});
  const [fileLoading, setFileLoading] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);

  const activeRepo =
    OPEN_SOURCE_REPOS.find((r) => r.id === selectedRepoId) ?? OPEN_SOURCE_REPOS[0];

  // Load pre-built local repository tree index once
  useEffect(() => {
    let cancelled = false;
    setIndexLoading(true);
    fetch("/repos-index.json")
      .then((res) => (res.ok ? res.json() : {}))
      .then((data: RepoIndexMap) => {
        if (!cancelled) setRepoIndex(data);
      })
      .catch(() => {
        // Ignore if index unavailable; GitHub API fallback is handled below
      })
      .finally(() => {
        if (!cancelled) setIndexLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Fallback to GitHub Trees API if a repo is missing from static index
  useEffect(() => {
    if (repoIndex[activeRepo.id]?.length) return;
    let cancelled = false;
    fetch(
      `https://api.github.com/repos/${activeRepo.owner}/${activeRepo.repo}/git/trees/${activeRepo.branch}?recursive=1`,
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { tree?: Array<{ path: string; type: string }> } | null) => {
        if (cancelled || !data?.tree) return;
        const paths = data.tree
          .filter((item) => item.type === "blob")
          .map((item) => item.path);
        setRepoIndex((prev) => ({ ...prev, [activeRepo.id]: paths }));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeRepo, repoIndex]);

  // Fetch exact raw source file from upstream GitHub repo
  useEffect(() => {
    const cacheKey = `${activeRepo.id}:${selectedPath}`;
    if (fileCache[cacheKey] !== undefined) {
      setFileError(null);
      return;
    }

    let cancelled = false;
    setFileLoading(true);
    setFileError(null);

    const rawUrl = `https://raw.githubusercontent.com/${activeRepo.owner}/${activeRepo.repo}/${activeRepo.branch}/${selectedPath}`;
    fetch(rawUrl)
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status} fetching ${selectedPath}`);
        }
        const text = await res.text();
        if (!cancelled) {
          setFileCache((prev) => ({ ...prev, [cacheKey]: text }));
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setFileError(
            err instanceof Error ? err.message : "Failed to load upstream source file.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setFileLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeRepo, fileCache, selectedPath]);

  const allFilesForRepo = repoIndex[activeRepo.id] ?? activeRepo.featuredPaths;

  const filteredFiles = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allFilesForRepo;
    return allFilesForRepo.filter((p) => p.toLowerCase().includes(q));
  }, [allFilesForRepo, query]);

  const activeCacheKey = `${activeRepo.id}:${selectedPath}`;
  const activeFileContent = fileCache[activeCacheKey];

  const downloadInstallScript = () => {
    const script = `#!/usr/bin/env bash
set -euo pipefail
mkdir -p repos
git clone --depth 1 https://github.com/frida/frida.git repos/frida
git clone --depth 1 https://github.com/skylot/jadx.git repos/jadx
git clone --depth 1 https://github.com/ibotpeaches/apktool.git repos/apktool
git clone --depth 1 https://github.com/NationalSecurityAgency/ghidra.git repos/ghidra
echo "Done! All 4 repositories cloned into ./repos"
`;
    triggerBlobDownload(
      new Blob([script], { type: "text/x-shellscript;charset=utf-8" }),
      "install-re-repos.sh",
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="type-h2 text-[#151515]">
            Open-Source Reverse Engineering Repositories
          </h2>
          <p className="type-body-md text-[#757575] mt-0.5">
            Browse and read the exact upstream source code of JADX, Apktool, Ghidra, and Frida for educational study, or clone them locally.
          </p>
        </div>
        <button
          type="button"
          onClick={downloadInstallScript}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#151515] px-3 text-xs font-medium text-white hover:bg-[#2a2a2a] transition-colors cursor-pointer self-start sm:self-auto"
        >
          <Download className="h-3.5 w-3.5" />
          Download install-re-repos.sh
        </button>
      </div>

      {/* Repo Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {OPEN_SOURCE_REPOS.map((repo) => {
          const isActive = repo.id === activeRepo.id;
          const fileCount = repoIndex[repo.id]?.length;
          return (
            <button
              key={repo.id}
              type="button"
              onClick={() => {
                setSelectedRepoId(repo.id);
                setSelectedPath(repo.featuredPaths[0] ?? "README.md");
                setQuery("");
              }}
              className={`text-left rounded-xl p-4 ring-1 transition-all cursor-pointer ${
                isActive
                  ? "bg-[#E5F0FF]/45 ring-[#1F78FF]"
                  : "bg-white ring-[#EDEDED] hover:bg-[#FAFAFA]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#151515]">
                  <FolderGit2 className="h-3.5 w-3.5 text-[#1F78FF]" />
                  {repo.owner}/{repo.repo}
                </span>
              </div>
              <div className="mt-2 text-sm font-medium text-[#151515]">
                {repo.name}
              </div>
              <div className="mt-1 type-body-sm text-[#757575] line-clamp-2">
                {repo.summary}
              </div>
              <div className="mt-3 flex items-center justify-between type-code text-[11px] text-[#757575]">
                <span>{repo.license}</span>
                <span>
                  {fileCount ? `${fileCount.toLocaleString()} files` : repo.branch}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* CLI recipes + Featured quick links */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl bg-white p-4 ring-1 ring-[#EDEDED]">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <span className="text-xs font-medium text-[#151515] flex items-center gap-1.5">
              <Terminal className="h-3.5 w-3.5 text-[#757575]" />
              Local CLI Commands for {apkFileName}
            </span>
            <a
              href={activeRepo.githubUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs text-[#1F78FF] hover:underline"
            >
              GitHub
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
          <div className="space-y-2">
            {activeRepo.cliCommands(apkFileName, packageName).map((item) => (
              <div
                key={item.label}
                className="rounded-lg bg-[#FAFAFA] p-2.5 ring-1 ring-[#EDEDED]"
              >
                <div className="type-body-sm text-[#757575]">{item.label}</div>
                <pre className="mt-1 type-code text-[#151515] overflow-x-auto">
                  {item.cmd}
                </pre>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl bg-white p-4 ring-1 ring-[#EDEDED]">
          <div className="text-xs font-medium text-[#151515] flex items-center gap-1.5 mb-2.5">
            <BookOpen className="h-3.5 w-3.5 text-[#757575]" />
            Key Educational Entry Points in {activeRepo.repo}
          </div>
          <div className="space-y-1.5">
            {activeRepo.featuredPaths.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setSelectedPath(p)}
                className={`w-full text-left flex items-center gap-2 rounded-lg px-2.5 py-2 transition-colors cursor-pointer ${
                  selectedPath === p
                    ? "bg-[#E5F0FF]/60 text-[#151515]"
                    : "bg-[#FAFAFA] text-[#757575] hover:text-[#151515] hover:bg-[#F5F5F5]"
                }`}
              >
                <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[#1F78FF]" />
                <span className="type-code truncate">{p}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Live Source Explorer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-4 rounded-xl bg-white ring-1 ring-[#EDEDED] overflow-hidden flex flex-col max-h-[620px]">
          <div className="p-3 border-b border-[#EDEDED] bg-[#FAFAFA] space-y-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-[#A5A5A5] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Search ${allFilesForRepo.length.toLocaleString()} files in ${activeRepo.repo}...`}
                className="w-full h-8 rounded-lg bg-white pl-8 pr-3 text-xs text-[#151515] ring-1 ring-[#EDEDED] placeholder:text-[#A5A5A5] focus:outline-none focus:ring-[#1F78FF]"
              />
            </div>
            <div className="type-body-sm text-[#757575] flex items-center justify-between">
              <span>
                {indexLoading
                  ? "Loading file index..."
                  : `${filteredFiles.length.toLocaleString()} matching file(s)`}
              </span>
              <span className="type-code">{activeRepo.branch}</span>
            </div>
          </div>

          <div className="overflow-y-auto divide-y divide-[#F5F5F5] flex-1">
            {filteredFiles.slice(0, 300).map((filePath) => {
              const isSelected = selectedPath === filePath;
              return (
                <button
                  key={filePath}
                  type="button"
                  onClick={() => setSelectedPath(filePath)}
                  className={`w-full text-left px-3.5 py-2 transition-colors cursor-pointer ${
                    isSelected ? "bg-[#E5F0FF]/60" : "hover:bg-[#FAFAFA]"
                  }`}
                >
                  <div className="type-code text-[#151515] truncate" title={filePath}>
                    {filePath}
                  </div>
                </button>
              );
            })}
          </div>
          {filteredFiles.length > 300 && (
            <div className="px-3 py-2 border-t border-[#EDEDED] bg-[#FAFAFA] type-body-sm text-[#757575]">
              Showing first 300 of {filteredFiles.length.toLocaleString()} files. Filter to narrow down.
            </div>
          )}
        </div>

        <div className="lg:col-span-8">
          {fileLoading ? (
            <div className="rounded-xl bg-[#FAFAFA] p-12 ring-1 ring-[#EDEDED] flex items-center justify-center gap-2 text-xs text-[#757575]">
              <Loader2 className="h-4 w-4 animate-spin text-[#1F78FF]" />
              Fetching exact upstream source file from {activeRepo.owner}/{activeRepo.repo}...
            </div>
          ) : fileError ? (
            <div className="rounded-xl bg-[#FEF2F2] p-6 ring-1 ring-[#FECACA] text-xs text-[#B91C1C]">
              {fileError}
            </div>
          ) : (
            <CodeViewer
              title={`${activeRepo.owner}/${activeRepo.repo}/${selectedPath}`}
              code={activeFileContent ?? ""}
              downloadName={selectedPath.split("/").pop() || "source.txt"}
              maxHeightClass="max-h-[580px]"
            />
          )}
        </div>
      </div>
    </div>
  );
}
