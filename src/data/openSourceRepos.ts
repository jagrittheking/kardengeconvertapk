export interface RepoConfig {
  id: "jadx" | "apktool" | "ghidra" | "frida";
  name: string;
  owner: string;
  repo: string;
  branch: string;
  license: string;
  role: string;
  summary: string;
  githubUrl: string;
  featuredPaths: string[];
  cliCommands: (apkFile: string, pkgName: string) => Array<{ label: string; cmd: string }>;
}

export const OPEN_SOURCE_REPOS: RepoConfig[] = [
  {
    id: "jadx",
    name: "JADX (Dex to Java Decompiler)",
    owner: "skylot",
    repo: "jadx",
    branch: "master",
    license: "Apache-2.0",
    role: "DEX -> Java Decompiler",
    summary:
      "Command-line and GUI tools for producing Java source code from Android Dex and APK files, including resource decoding and deobfuscation.",
    githubUrl: "https://github.com/skylot/jadx",
    featuredPaths: [
      "README.md",
      "build.gradle.kts",
      "jadx-core/src/main/java/jadx/api/JadxDecompiler.java",
      "jadx-core/src/main/java/jadx/core/dex/nodes/RootNode.java",
      "jadx-cli/src/main/java/jadx/cli/JadxCLI.java",
    ],
    cliCommands: (apkFile) => [
      { label: "Decompile APK to Gradle source", cmd: `jadx -d ./out-src "${apkFile}"` },
      { label: "Decompile with deobfuscation", cmd: `jadx --deobf -d ./out-src "${apkFile}"` },
      { label: "Open interactive JADX GUI", cmd: `jadx-gui "${apkFile}"` },
    ],
  },
  {
    id: "apktool",
    name: "Apktool",
    owner: "iBotPeaches",
    repo: "Apktool",
    branch: "main",
    license: "Apache-2.0",
    role: "Resource & Smali Disassembler",
    summary:
      "Tool for reverse engineering 3rd-party closed Android binary files: decodes resources.arsc, binary XMLs, and disassembles DEX into Smali.",
    githubUrl: "https://github.com/ibotpeaches/apktool",
    featuredPaths: [
      "README.md",
      "build.gradle.kts",
      "brut.apktool/apktool-lib/src/main/java/brut/androlib/ApkDecoder.java",
      "brut.apktool/apktool-lib/src/main/java/brut/androlib/res/decoder/AXmlResourceParser.java",
      "brut.apktool/apktool-cli/src/main/java/brut/apktool/Main.java",
    ],
    cliCommands: (apkFile) => [
      { label: "Decode resources & Smali", cmd: `apktool d "${apkFile}" -o ./decoded-apk` },
      { label: "Decode resources only (skip DEX)", cmd: `apktool d -s "${apkFile}" -o ./decoded-res` },
      { label: "Inspect framework metadata", cmd: `apktool empty-framework-dir` },
    ],
  },
  {
    id: "ghidra",
    name: "Ghidra (NSA SRE Framework)",
    owner: "NationalSecurityAgency",
    repo: "ghidra",
    branch: "master",
    license: "Apache-2.0",
    role: "Native ELF / .so & DEX Disassembler",
    summary:
      "Software reverse engineering suite developed by the NSA for analyzing compiled native ARM/x86 libraries (lib/*.so), Dalvik bytecode, and binary protocols.",
    githubUrl: "https://github.com/NationalSecurityAgency/ghidra",
    featuredPaths: [
      "README.md",
      "build.gradle",
      "Ghidra/Processors/Dalvik/data/languages/Dalvik.slaspec",
      "Ghidra/Features/Decompiler/README.txt",
    ],
    cliCommands: (apkFile) => [
      {
        label: "Headless native .so / APK import",
        cmd: `analyzeHeadless ./ghidra-proj ApkProject -import "${apkFile}"`,
      },
      { label: "Launch Ghidra GUI", cmd: `./ghidraRun` },
    ],
  },
  {
    id: "frida",
    name: "Frida",
    owner: "frida",
    repo: "frida",
    branch: "main",
    license: "wxWindows / LGPL",
    role: "Dynamic Instrumentation Toolkit",
    summary:
      "Dynamic instrumentation toolkit for developers, reverse engineers, and security researchers to trace functions and inspect runtime behavior on Android.",
    githubUrl: "https://github.com/frida/frida",
    featuredPaths: ["README.md", "meson.build"],
    cliCommands: (_apkFile, pkgName) => [
      { label: "List running processes via USB", cmd: `frida-ps -Uai` },
      {
        label: "Trace open/network calls in your app",
        cmd: `frida-trace -U -i "open*" -f ${pkgName || "com.example.app"}`,
      },
    ],
  },
];
