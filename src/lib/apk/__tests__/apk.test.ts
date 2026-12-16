import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { parseApkBuffer } from "../analyzer";
import {
  buildJsonReport,
  buildMarkdownReport,
  exportAssetsAndResZip,
  exportCleanZip,
  exportDexSmaliZip,
  exportOpenSourceZip,
} from "../converters";
import { createSampleApkBuffer } from "../sampleApk";

describe("kardengeconvertapk binary APK parser & converters", () => {
  it("parses binary AXML manifest, DEX bytecode, and resources.arsc from a real APK buffer", async () => {
    const apkBytes = await createSampleApkBuffer();
    const result = await parseApkBuffer("sample-converter-demo.apk", apkBytes, {
      isSample: true,
    });

    expect(result.manifest.packageName).toBe("dev.kardenge.sampleapp");
    expect(result.manifest.versionCode).toBe("42");
    expect(result.manifest.versionName).toBe("2.4.0");
    expect(result.manifest.minSdkVersion).toBe("24");
    expect(result.manifest.targetSdkVersion).toBe("34");
    expect(result.manifest.permissions).toContain("android.permission.INTERNET");
    expect(result.manifest.components.length).toBe(2);
    expect(result.manifest.rawXml).toContain("kardengeconvertapk.vercel.app");

    expect(result.dexFiles).toHaveLength(1);
    const dex = result.dexFiles[0];
    expect(dex.version).toBe("035");
    expect(dex.classCount).toBe(2);
    expect(dex.classes.map((c) => c.simpleName)).toEqual([
      "MainActivity",
      "SyncService",
    ]);

    const mainActivity = dex.classes[0];
    expect(mainActivity.javaCode).toContain("class MainActivity extends AppCompatActivity");
    expect(mainActivity.javaCode).toContain("onCreate()");
    expect(mainActivity.smaliCode).toContain("const-string");
    expect(mainActivity.smaliCode).toContain("invoke-virtual");

    expect(result.extractedUrls).toContain(
      "https://api.kardengeconvertapk.vercel.app/v1/status",
    );
    expect(result.resourceTable?.stringPoolCount).toBe(3);
    expect(result.signature.v1Present).toBe(true);
    expect(result.frameworks.some((f) => f.name === "Kotlin")).toBe(true);
  });

  it("exports an open-source Gradle project ZIP with Java, Smali, Manifest, and assets", async () => {
    const apkBytes = await createSampleApkBuffer();
    const result = await parseApkBuffer("demo.apk", apkBytes);

    const openSourceBlob = await exportOpenSourceZip(result, apkBytes);
    const outZip = await JSZip.loadAsync(await openSourceBlob.arrayBuffer());
    const paths = Object.keys(outZip.files);

    expect(paths).toContain("demo-src/settings.gradle.kts");
    expect(paths).toContain("demo-src/app/build.gradle.kts");
    expect(paths).toContain("demo-src/app/src/main/AndroidManifest.xml");
    expect(paths).toContain(
      "demo-src/app/src/main/java/dev/kardenge/sampleapp/MainActivity.java",
    );
    expect(paths).toContain(
      "demo-src/app/src/main/smali/dev/kardenge/sampleapp/MainActivity.smali",
    );
    expect(paths).toContain("demo-src/app/src/main/assets/app_config.json");

    const dexBlob = await exportDexSmaliZip(result, apkBytes);
    const dexZip = await JSZip.loadAsync(await dexBlob.arrayBuffer());
    expect(Object.keys(dexZip.files)).toContain("raw-dex/classes.dex");

    const resBlob = await exportAssetsAndResZip(result, apkBytes);
    const resZip = await JSZip.loadAsync(await resBlob.arrayBuffer());
    expect(Object.keys(resZip.files)).toContain("resources-summary.json");

    const cleanZipBlob = await exportCleanZip(apkBytes);
    const cleanZip = await JSZip.loadAsync(await cleanZipBlob.arrayBuffer());
    expect(Object.keys(cleanZip.files)).toContain("AndroidManifest.xml");

    const md = buildMarkdownReport(result);
    expect(md).toContain("dev.kardenge.sampleapp");
    const json = JSON.parse(buildJsonReport(result));
    expect(json.manifest.packageName).toBe("dev.kardenge.sampleapp");
  });
});
