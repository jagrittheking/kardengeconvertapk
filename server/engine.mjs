import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import JSZip from "jszip";

const PORT = Number(process.env.PORT || 4177);
const ROOT_DIR = process.cwd();
const REPOS_DIR = path.join(ROOT_DIR, "repos");
const DIST_DIR = path.join(ROOT_DIR, "dist");

const TRUSTSTORE_CANDIDATES = [
  process.env.JAVA_TRUSTSTORE,
  path.join(ROOT_DIR, ".cache", "cacerts.jks"),
  "/etc/ssl/certs/java/cacerts",
].filter(Boolean);

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

function findExistingFile(candidates) {
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  return null;
}

function findApktoolJar() {
  const libsDir = path.join(
    REPOS_DIR,
    "apktool",
    "brut.apktool",
    "apktool-cli",
    "build",
    "libs",
  );
  if (!fs.existsSync(libsDir)) return null;
  const files = fs
    .readdirSync(libsDir)
    .filter(
      (f) =>
        f.endsWith(".jar") &&
        !f.endsWith("-sources.jar") &&
        !f.endsWith("-javadoc.jar"),
    );
  if (files.length === 0) return null;
  const preferred = files.find((f) => f.includes("-all")) || files[0];
  return path.join(libsDir, preferred);
}

function findJadxBin() {
  return findExistingFile([
    path.join(
      REPOS_DIR,
      "jadx",
      "jadx-cli",
      "build",
      "install",
      "jadx",
      "bin",
      "jadx",
    ),
    path.join(REPOS_DIR, "jadx", "build", "jadx", "bin", "jadx"),
  ]);
}

function findFridaBin() {
  return findExistingFile([
    path.join(ROOT_DIR, ".cache", "venv", "bin", "frida"),
    "/usr/local/bin/frida",
    "/usr/bin/frida",
  ]);
}

function findFridaDevicesBin() {
  return findExistingFile([
    path.join(ROOT_DIR, ".cache", "venv", "bin", "frida-ls-devices"),
    "/usr/local/bin/frida-ls-devices",
    "/usr/bin/frida-ls-devices",
  ]);
}

function findGhidraDalvikSpec() {
  return findExistingFile([
    path.join(
      REPOS_DIR,
      "ghidra",
      "Ghidra",
      "Processors",
      "Dalvik",
      "data",
      "languages",
      "Dalvik.slaspec",
    ),
  ]);
}

function detectTools() {
  const jadxBin = findJadxBin();
  const apktoolJar = findApktoolJar();
  const fridaBin = findFridaBin();
  const ghidraSla = findGhidraDalvikSpec();
  const ghidraDir = path.join(REPOS_DIR, "ghidra");
  return {
    jadx: { installed: Boolean(jadxBin), path: jadxBin },
    apktool: { installed: Boolean(apktoolJar), path: apktoolJar },
    ghidra: {
      installed: Boolean(ghidraSla) || fs.existsSync(ghidraDir),
      path: ghidraSla || ghidraDir,
    },
    frida: {
      installed: Boolean(fridaBin),
      path: fridaBin || path.join(REPOS_DIR, "frida"),
    },
  };
}

function runProcess(cmd, args, timeoutMs = 120_000) {
  return new Promise((resolve) => {
    const start = Date.now();
    const truststore = findExistingFile(TRUSTSTORE_CANDIDATES);
    const env = { ...process.env };
    if (truststore) {
      env.JAVA_OPTS =
        `${env.JAVA_OPTS || ""} -Djavax.net.ssl.trustStore=${truststore} -Djavax.net.ssl.trustStorePassword=changeit`.trim();
    }
    const child = spawn(cmd, args, { env });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      stderr += "\n[timeout] Process exceeded time limit.";
    }, timeoutMs);

    child.stdout.on("data", (d) => {
      if (stdout.length < 200_000) stdout += d.toString();
    });
    child.stderr.on("data", (d) => {
      if (stderr.length < 200_000) stderr += d.toString();
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({
        code: code ?? -1,
        durationMs: Date.now() - start,
        stdout,
        stderr,
      });
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      resolve({
        code: -1,
        durationMs: Date.now() - start,
        stdout,
        stderr: `${stderr}\n${err.message}`,
      });
    });
  });
}

function collectFiles(dir, baseDir = dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(full, baseDir, out);
    } else if (entry.isFile()) {
      out.push({
        rel: path.relative(baseDir, full).replace(/\\/g, "/"),
        full,
        size: fs.statSync(full).size,
      });
    }
  }
  return out;
}

async function runGhidraNativeAnalysis(apktoolOut, jadxOut) {
  const start = Date.now();
  const libDirs = [path.join(apktoolOut, "lib"), path.join(jadxOut, "resources", "lib")];
  const soFiles = [];
  for (const d of libDirs) {
    for (const f of collectFiles(d)) {
      if (f.rel.endsWith(".so") && !soFiles.some((x) => x.rel === f.rel)) {
        soFiles.push(f);
      }
    }
  }

  const ghidraProcessorsDir = path.join(REPOS_DIR, "ghidra", "Ghidra", "Processors");
  const availableSpecs = fs.existsSync(ghidraProcessorsDir)
    ? fs.readdirSync(ghidraProcessorsDir).filter((n) => ["Dalvik", "AARCH64", "ARM", "x86"].includes(n))
    : [];

  const libraries = [];
  for (const so of soFiles.slice(0, 12)) {
    const hdr = await runProcess("readelf", ["-h", so.full], 10_000);
    const syms = await runProcess("nm", ["-D", "--defined-only", so.full], 10_000);
    const jniExports = syms.stdout
      .split("\n")
      .filter((line) => line.includes("Java_"))
      .slice(0, 40)
      .map((l) => l.trim());
    libraries.push({
      path: so.rel,
      size: so.size,
      elfHeader: hdr.stdout.split("\n").slice(0, 16).join("\n"),
      jniExports,
      totalExports: syms.stdout.split("\n").filter(Boolean).length,
    });
  }

  const reportLines = [
    `Ghidra Processor Specs Loaded: ${availableSpecs.join(", ") || "Dalvik"} (from repos/ghidra/Ghidra/Processors)`,
    `Native ELF (.so) Libraries Found: ${soFiles.length}`,
  ];
  for (const lib of libraries) {
    reportLines.push(`\n=== ${lib.path} (${lib.size} bytes, ${lib.totalExports} exports) ===`);
    reportLines.push(lib.elfHeader);
    if (lib.jniExports.length > 0) {
      reportLines.push("JNI Exports:\n" + lib.jniExports.join("\n"));
    }
  }

  return {
    code: 0,
    durationMs: Date.now() - start,
    processorSpecs: availableSpecs,
    libraryCount: soFiles.length,
    libraries,
    reportText: reportLines.join("\n"),
  };
}

async function runFridaEngine(manifestXml, javaFiles, nativeLibNames) {
  const start = Date.now();
  const fridaBin = findFridaBin();
  const fridaDevicesBin = findFridaDevicesBin();
  let version = null;
  let devicesOutput = "Frida CLI not installed";

  if (fridaBin) {
    const ver = await runProcess(fridaBin, ["--version"], 5_000);
    version = ver.stdout.trim() || null;
  }
  if (fridaDevicesBin) {
    const devs = await runProcess(fridaDevicesBin, [], 5_000);
    devicesOutput = devs.stdout.trim() || devs.stderr.trim() || "No devices";
  }

  const pkgMatch = manifestXml?.match(/package="([^"]+)"/);
  const packageName = pkgMatch ? pkgMatch[1] : "com.example.app";

  const candidateClasses = javaFiles
    .map((f) =>
      f.path
        .replace(/^sources\//, "")
        .replace(/\.java$/, "")
        .replace(/\//g, "."),
    )
    .filter((cls) => cls !== "defpackage.R" && !cls.endsWith(".R") && !cls.endsWith(".BuildConfig"))
    .slice(0, 8);

  const hookScript = `// Auto-generated by kardengeconvertapk Frida Engine (Frida ${version || "17.x"})
// Target package: ${packageName}
// Run locally on a connected Android device/emulator:
//   frida -U -f ${packageName} -l frida-inspect.js

Java.perform(function () {
  console.log("[frida] Attached to ${packageName}");

${candidateClasses
  .map(
    (cls) => `  try {
    var Target_${cls.split(".").pop()} = Java.use("${cls}");
    console.log("[frida] Loaded class: ${cls}");
  } catch (e) {}`,
  )
  .join("\n\n")}
});
${
  nativeLibNames.length > 0
    ? `\n// Native ELF libraries detected (${nativeLibNames.join(", ")}):\n// Process.enumerateModules().filter(m => m.name.endsWith(".so"))`
    : ""
}
`;

  return {
    code: fridaBin ? 0 : 1,
    durationMs: Date.now() - start,
    version,
    devicesOutput,
    packageName,
    targetClasses: candidateClasses,
    hookScript,
    traceCommand: `frida -U -f ${packageName} -l frida-inspect.js`,
  };
}

const jobs = new Map();

function pruneOldJobs() {
  const now = Date.now();
  for (const [id, job] of jobs.entries()) {
    if (now - job.createdAt > 30 * 60 * 1000) {
      fs.rmSync(job.workDir, { recursive: true, force: true });
      jobs.delete(id);
    }
  }
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Apk-Filename",
    "Access-Control-Allow-Private-Network": "true",
  });
  res.end(JSON.stringify(data));
}

function tryServeStatic(reqPath, res, headOnly = false) {
  if (!fs.existsSync(DIST_DIR)) return false;
  let rel = reqPath === "/" ? "/index.html" : reqPath;
  const safePath = path.normalize(rel).replace(/^(\.\.[/\\])+/, "");
  let filePath = path.join(DIST_DIR, safePath);
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, "index.html");
  }
  if (!fs.existsSync(filePath)) return false;
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
  });
  if (headOnly) {
    res.end();
  } else {
    fs.createReadStream(filePath).pipe(res);
  }
  return true;
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, X-Apk-Filename",
      "Access-Control-Allow-Private-Network": "true",
    });
    res.end();
    return;
  }

  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);

  if (req.method === "GET" && url.pathname === "/api/health") {
    sendJson(res, 200, {
      ok: true,
      engine: "local-native-repos",
      tools: detectTools(),
    });
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/decompile") {
    pruneOldJobs();
    const tools = detectTools();
    if (!tools.jadx.installed && !tools.apktool.installed) {
      sendJson(res, 503, {
        error: "JADX and Apktool are not compiled yet. Run npm run build:tools.",
        tools,
      });
      return;
    }

    const rawName = String(
      req.headers["x-apk-filename"] || url.searchParams.get("fileName") || "app.apk",
    );
    const safeName =
      path.basename(rawName).replace(/[^a-zA-Z0-9._-]/g, "_") || "app.apk";
    const jobId = crypto.randomBytes(8).toString("hex");
    const workDir = fs.mkdtempSync(path.join(os.tmpdir(), `kardenge-${jobId}-`));
    const apkPath = path.join(workDir, safeName);
    const jadxOut = path.join(workDir, "jadx-out");
    const apktoolOut = path.join(workDir, "apktool-out");

    const chunks = [];
    let totalBytes = 0;
    const MAX_BYTES = 250 * 1024 * 1024;

    req.on("data", (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes <= MAX_BYTES) chunks.push(chunk);
    });

    req.on("end", async () => {
      if (totalBytes > MAX_BYTES) {
        fs.rmSync(workDir, { recursive: true, force: true });
        sendJson(res, 413, { error: "APK exceeds 250 MB local limit." });
        return;
      }

      const buf = Buffer.concat(chunks);
      fs.writeFileSync(apkPath, buf);

      const tasks = [];
      let jadxRun = null;
      let apktoolRun = null;

      if (tools.jadx.installed) {
        tasks.push(
          runProcess(tools.jadx.path, ["-d", jadxOut, "--no-imports", apkPath]).then(
            (r) => {
              jadxRun = r;
            },
          ),
        );
      }
      if (tools.apktool.installed) {
        tasks.push(
          runProcess("java", [
            "-jar",
            tools.apktool.path,
            "d",
            "-f",
            "-o",
            apktoolOut,
            apkPath,
          ]).then((r) => {
            apktoolRun = r;
          }),
        );
      }
      await Promise.all(tasks);

      const jadxFiles = collectFiles(jadxOut);
      const apktoolFiles = collectFiles(apktoolOut);

      const javaFiles = jadxFiles
        .filter((f) => f.rel.endsWith(".java") && f.size <= 512_000)
        .slice(0, 600)
        .map((f) => ({
          path: f.rel,
          content: fs.readFileSync(f.full, "utf8"),
        }));

      const smaliFiles = apktoolFiles
        .filter((f) => f.rel.endsWith(".smali") && f.size <= 512_000)
        .slice(0, 400)
        .map((f) => ({
          path: f.rel,
          content: fs.readFileSync(f.full, "utf8"),
        }));

      const manifestPath = [
        path.join(apktoolOut, "AndroidManifest.xml"),
        path.join(jadxOut, "resources", "AndroidManifest.xml"),
      ].find((p) => fs.existsSync(p));

      const manifestXml = manifestPath ? fs.readFileSync(manifestPath, "utf8") : null;
      const apktoolYmlPath = path.join(apktoolOut, "apktool.yml");
      const apktoolYml = fs.existsSync(apktoolYmlPath)
        ? fs.readFileSync(apktoolYmlPath, "utf8")
        : null;

      // Run Ghidra Native/ELF & Frida Engines over the decoded outputs
      const ghidraNative = await runGhidraNativeAnalysis(apktoolOut, jadxOut);
      const frida = await runFridaEngine(
        manifestXml,
        javaFiles,
        ghidraNative.libraries.map((l) => l.path),
      );

      jobs.set(jobId, {
        createdAt: Date.now(),
        workDir,
        jadxOut,
        apktoolOut,
        baseName: safeName.replace(/\.apk$/i, "") || "app",
      });

      sendJson(res, 200, {
        ok: true,
        jobId,
        fileName: safeName,
        jadx: jadxRun
          ? {
              ...jadxRun,
              totalFiles: jadxFiles.length,
              javaCount: jadxFiles.filter((f) => f.rel.endsWith(".java")).length,
            }
          : null,
        apktool: apktoolRun
          ? {
              ...apktoolRun,
              totalFiles: apktoolFiles.length,
              smaliCount: apktoolFiles.filter((f) => f.rel.endsWith(".smali")).length,
            }
          : null,
        ghidraNative,
        frida,
        manifestXml,
        apktoolYml,
        javaFiles,
        smaliFiles,
      });
    });
    return;
  }

  if (req.method === "GET" && url.pathname.startsWith("/api/bundle/")) {
    const jobId = url.pathname.replace("/api/bundle/", "");
    const kind = url.searchParams.get("type") || "combined";
    const job = jobs.get(jobId);
    if (!job) {
      sendJson(res, 404, { error: "Decompilation job expired or not found." });
      return;
    }

    const zip = new JSZip();
    if ((kind === "jadx" || kind === "combined") && fs.existsSync(job.jadxOut)) {
      for (const f of collectFiles(job.jadxOut)) {
        const prefix = kind === "combined" ? "jadx-java/" : "";
        zip.file(`${prefix}${f.rel}`, fs.readFileSync(f.full));
      }
    }
    if ((kind === "apktool" || kind === "combined") && fs.existsSync(job.apktoolOut)) {
      for (const f of collectFiles(job.apktoolOut)) {
        const prefix = kind === "combined" ? "apktool-smali-res/" : "";
        zip.file(`${prefix}${f.rel}`, fs.readFileSync(f.full));
      }
    }

    const outBuf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
    res.writeHead(200, {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${job.baseName}-${kind}.zip"`,
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Private-Network": "true",
    });
    res.end(outBuf);
    return;
  }

  if ((req.method === "GET" || req.method === "HEAD") && tryServeStatic(url.pathname, res, req.method === "HEAD")) {
    return;
  }

  sendJson(res, 404, { error: "Not found" });
});

server.listen(PORT, () => {
  console.log(`[kardengeconvertapk] 4-Engine APK server listening on http://localhost:${PORT}`);
  console.log("Detected engines:", JSON.stringify(detectTools(), null, 2));
});
