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

const TRUSTSTORE_CANDIDATES = [
  process.env.JAVA_TRUSTSTORE,
  path.join(ROOT_DIR, ".cache", "cacerts.jks"),
  "/etc/ssl/certs/java/cacerts",
].filter(Boolean);

function findExistingFile(candidates) {
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  return null;
}

function findApktoolJar() {
  const libsDir = path.join(REPOS_DIR, "apktool", "brut.apktool", "apktool-cli", "build", "libs");
  if (!fs.existsSync(libsDir)) return null;
  const files = fs.readdirSync(libsDir).filter((f) => f.endsWith(".jar") && !f.endsWith("-sources.jar") && !f.endsWith("-javadoc.jar"));
  if (files.length === 0) return null;
  const preferred = files.find((f) => f.includes("-all")) || files[0];
  return path.join(libsDir, preferred);
}

function findJadxBin() {
  return findExistingFile([
    path.join(REPOS_DIR, "jadx", "jadx-cli", "build", "install", "jadx", "bin", "jadx"),
    path.join(REPOS_DIR, "jadx", "build", "jadx", "bin", "jadx"),
  ]);
}

function detectTools() {
  const jadxBin = findJadxBin();
  const apktoolJar = findApktoolJar();
  const ghidraDir = path.join(REPOS_DIR, "ghidra");
  const fridaDir = path.join(REPOS_DIR, "frida");
  return {
    jadx: { installed: Boolean(jadxBin), path: jadxBin },
    apktool: { installed: Boolean(apktoolJar), path: apktoolJar },
    ghidra: { repoCloned: fs.existsSync(ghidraDir), path: ghidraDir },
    frida: { repoCloned: fs.existsSync(fridaDir), path: fridaDir },
  };
}

function runProcess(cmd, args, timeoutMs = 120_000) {
  return new Promise((resolve) => {
    const start = Date.now();
    const truststore = findExistingFile(TRUSTSTORE_CANDIDATES);
    const env = { ...process.env };
    if (truststore) {
      env.JAVA_OPTS = `${env.JAVA_OPTS || ""} -Djavax.net.ssl.trustStore=${truststore} -Djavax.net.ssl.trustStorePassword=changeit`.trim();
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
        error: "Neither JADX nor Apktool is compiled yet under repos/. Run npm run build:tools first.",
        tools,
      });
      return;
    }

    const rawName = String(req.headers["x-apk-filename"] || url.searchParams.get("fileName") || "app.apk");
    const safeName = path.basename(rawName).replace(/[^a-zA-Z0-9._-]/g, "_") || "app.apk";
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
          runProcess(tools.jadx.path, ["-d", jadxOut, "--no-imports", apkPath]).then((r) => {
            jadxRun = r;
          }),
        );
      }
      if (tools.apktool.installed) {
        tasks.push(
          runProcess("java", ["-jar", tools.apktool.path, "d", "-f", "-o", apktoolOut, apkPath]).then((r) => {
            apktoolRun = r;
          }),
        );
      }
      await Promise.all(tasks);

      const jadxFiles = collectFiles(jadxOut);
      const apktoolFiles = collectFiles(apktoolOut);

      // Extract real JADX Java classes (up to 600 for UI preview; full set is in downloadable ZIP)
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
          ? { ...jadxRun, totalFiles: jadxFiles.length, javaCount: jadxFiles.filter((f) => f.rel.endsWith(".java")).length }
          : null,
        apktool: apktoolRun
          ? { ...apktoolRun, totalFiles: apktoolFiles.length, smaliCount: apktoolFiles.filter((f) => f.rel.endsWith(".smali")).length }
          : null,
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

  sendJson(res, 404, { error: "Not found" });
});

server.listen(PORT, () => {
  console.log(`[kardengeconvertapk] Native repo engine listening on http://localhost:${PORT}`);
  console.log("Detected tools:", JSON.stringify(detectTools(), null, 2));
});
