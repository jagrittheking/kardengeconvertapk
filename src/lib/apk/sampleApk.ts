import JSZip from "jszip";

function encodeU16(val: number): number[] {
  return [val & 0xff, (val >> 8) & 0xff];
}

function encodeU32(val: number): number[] {
  return [val & 0xff, (val >> 8) & 0xff, (val >> 16) & 0xff, (val >> 24) & 0xff];
}

function encodeUleb128(val: number): number[] {
  const out: number[] = [];
  let v = val >>> 0;
  do {
    let b = v & 0x7f;
    v >>>= 7;
    if (v !== 0) b |= 0x80;
    out.push(b);
  } while (v !== 0);
  return out;
}

function buildUtf8StringPoolChunk(strings: string[]): Uint8Array {
  const utf8Encoder = new TextEncoder();
  const entries: number[][] = [];
  let dataLen = 0;
  const offsets: number[] = [];

  for (const s of strings) {
    offsets.push(dataLen);
    const bytes = utf8Encoder.encode(s);
    const entry = [
      s.length & 0x7f,
      bytes.length & 0x7f,
      ...Array.from(bytes),
      0,
    ];
    entries.push(entry);
    dataLen += entry.length;
  }

  while (dataLen % 4 !== 0) {
    entries.push([0]);
    dataLen += 1;
  }

  const headerSize = 28;
  const offsetsSize = strings.length * 4;
  const stringsStart = headerSize + offsetsSize;
  const chunkSize = stringsStart + dataLen;

  const buf = new Uint8Array(chunkSize);
  const view = new DataView(buf.buffer);
  view.setUint16(0, 0x0001, true); // RES_STRING_POOL_TYPE
  view.setUint16(2, headerSize, true);
  view.setUint32(4, chunkSize, true);
  view.setUint32(8, strings.length, true);
  view.setUint32(12, 0, true); // styleCount
  view.setUint32(16, 0x00000100, true); // UTF-8 flag
  view.setUint32(20, stringsStart, true);
  view.setUint32(24, 0, true);

  for (let i = 0; i < offsets.length; i++) {
    view.setUint32(headerSize + i * 4, offsets[i], true);
  }

  let cursor = stringsStart;
  for (const e of entries) {
    buf.set(e, cursor);
    cursor += e.length;
  }
  return buf;
}

function buildSampleAxml(): Uint8Array {
  const strings = [
    "android",
    "http://schemas.android.com/apk/res/android",
    "package",
    "versionCode",
    "versionName",
    "minSdkVersion",
    "targetSdkVersion",
    "name",
    "label",
    "exported",
    "usesCleartextTraffic",
    "allowBackup",
    "scheme",
    "host",
    "manifest",
    "uses-sdk",
    "uses-permission",
    "application",
    "activity",
    "intent-filter",
    "action",
    "category",
    "data",
    "service",
    "dev.kardenge.sampleapp",
    "2.4.0",
    "Sample Converter Demo",
    "android.permission.INTERNET",
    "android.permission.ACCESS_NETWORK_STATE",
    "dev.kardenge.sampleapp.MainActivity",
    "dev.kardenge.sampleapp.SyncService",
    "android.intent.action.MAIN",
    "android.intent.action.VIEW",
    "android.intent.category.LAUNCHER",
    "android.intent.category.BROWSABLE",
    "https",
    "kardengeconvertapk.vercel.app",
  ];

  const idx = (s: string) => strings.indexOf(s);
  const nsUri = idx("http://schemas.android.com/apk/res/android");
  const nsPrefix = idx("android");

  const chunks: number[][] = [];
  chunks.push(Array.from(buildUtf8StringPoolChunk(strings)));

  // Start namespace
  chunks.push([
    ...encodeU16(0x0100),
    ...encodeU16(16),
    ...encodeU32(24),
    ...encodeU32(1),
    ...encodeU32(0xffffffff),
    ...encodeU32(nsPrefix),
    ...encodeU32(nsUri),
  ]);

  const pushStart = (
    elem: string,
    attrs: Array<{ ns: number; name: string; type: number; data: number; rawStr?: number }>,
  ) => {
    const chunkSize = 36 + attrs.length * 20;
    const arr: number[] = [
      ...encodeU16(0x0102),
      ...encodeU16(16),
      ...encodeU32(chunkSize),
      ...encodeU32(1),
      ...encodeU32(0xffffffff),
      ...encodeU32(0xffffffff),
      ...encodeU32(idx(elem)),
      ...encodeU16(0x0014),
      ...encodeU16(0x0014),
      ...encodeU16(attrs.length),
      ...encodeU16(0),
      ...encodeU16(0),
      ...encodeU16(0),
    ];
    for (const a of attrs) {
      arr.push(
        ...encodeU32(a.ns),
        ...encodeU32(idx(a.name)),
        ...encodeU32(a.rawStr ?? (a.type === 0x03 ? a.data : 0xffffffff)),
        ...encodeU16(8),
        0,
        a.type,
        ...encodeU32(a.data),
      );
    }
    chunks.push(arr);
  };

  const pushEnd = (elem: string) => {
    chunks.push([
      ...encodeU16(0x0103),
      ...encodeU16(16),
      ...encodeU32(24),
      ...encodeU32(1),
      ...encodeU32(0xffffffff),
      ...encodeU32(0xffffffff),
      ...encodeU32(idx(elem)),
    ]);
  };

  pushStart("manifest", [
    { ns: 0xffffffff, name: "package", type: 0x03, data: idx("dev.kardenge.sampleapp") },
    { ns: nsUri, name: "versionCode", type: 0x10, data: 42 },
    { ns: nsUri, name: "versionName", type: 0x03, data: idx("2.4.0") },
  ]);

  pushStart("uses-sdk", [
    { ns: nsUri, name: "minSdkVersion", type: 0x10, data: 24 },
    { ns: nsUri, name: "targetSdkVersion", type: 0x10, data: 34 },
  ]);
  pushEnd("uses-sdk");

  pushStart("uses-permission", [
    { ns: nsUri, name: "name", type: 0x03, data: idx("android.permission.INTERNET") },
  ]);
  pushEnd("uses-permission");

  pushStart("uses-permission", [
    { ns: nsUri, name: "name", type: 0x03, data: idx("android.permission.ACCESS_NETWORK_STATE") },
  ]);
  pushEnd("uses-permission");

  pushStart("application", [
    { ns: nsUri, name: "label", type: 0x03, data: idx("Sample Converter Demo") },
    { ns: nsUri, name: "allowBackup", type: 0x12, data: 0 },
    { ns: nsUri, name: "usesCleartextTraffic", type: 0x12, data: 0 },
  ]);

  pushStart("activity", [
    { ns: nsUri, name: "name", type: 0x03, data: idx("dev.kardenge.sampleapp.MainActivity") },
    { ns: nsUri, name: "exported", type: 0x12, data: 1 },
  ]);
  pushStart("intent-filter", []);
  pushStart("action", [
    { ns: nsUri, name: "name", type: 0x03, data: idx("android.intent.action.MAIN") },
  ]);
  pushEnd("action");
  pushStart("category", [
    { ns: nsUri, name: "name", type: 0x03, data: idx("android.intent.category.LAUNCHER") },
  ]);
  pushEnd("category");
  pushEnd("intent-filter");

  pushStart("intent-filter", []);
  pushStart("action", [
    { ns: nsUri, name: "name", type: 0x03, data: idx("android.intent.action.VIEW") },
  ]);
  pushEnd("action");
  pushStart("category", [
    { ns: nsUri, name: "name", type: 0x03, data: idx("android.intent.category.BROWSABLE") },
  ]);
  pushEnd("category");
  pushStart("data", [
    { ns: nsUri, name: "scheme", type: 0x03, data: idx("https") },
    { ns: nsUri, name: "host", type: 0x03, data: idx("kardengeconvertapk.vercel.app") },
  ]);
  pushEnd("data");
  pushEnd("intent-filter");
  pushEnd("activity");

  pushStart("service", [
    { ns: nsUri, name: "name", type: 0x03, data: idx("dev.kardenge.sampleapp.SyncService") },
    { ns: nsUri, name: "exported", type: 0x12, data: 0 },
  ]);
  pushEnd("service");

  pushEnd("application");
  pushEnd("manifest");

  chunks.push([
    ...encodeU16(0x0101),
    ...encodeU16(16),
    ...encodeU32(24),
    ...encodeU32(1),
    ...encodeU32(0xffffffff),
    ...encodeU32(nsPrefix),
    ...encodeU32(nsUri),
  ]);

  const bodyLen = chunks.reduce((acc, c) => acc + c.length, 0);
  const totalLen = 8 + bodyLen;
  const out = new Uint8Array(totalLen);
  const dv = new DataView(out.buffer);
  dv.setUint16(0, 0x0003, true); // RES_XML_TYPE
  dv.setUint16(2, 8, true);
  dv.setUint32(4, totalLen, true);

  let pos = 8;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

function buildSampleResourcesArsc(): Uint8Array {
  const globalPool = buildUtf8StringPoolChunk([
    "Sample Converter Demo",
    "https://kardengeconvertapk.vercel.app",
    "Ready",
  ]);
  const typeStrings = buildUtf8StringPoolChunk(["string"]);
  const keyStrings = buildUtf8StringPoolChunk(["app_name"]);

  // RES_TABLE_PACKAGE_TYPE header is 288 bytes (12 + 256 pkgName + 5*4)
  const pkgHeaderSize = 288;
  const pkgChunkSize = pkgHeaderSize + typeStrings.length + keyStrings.length;
  const pkgBuf = new Uint8Array(pkgChunkSize);
  const pkgDv = new DataView(pkgBuf.buffer);
  pkgDv.setUint16(0, 0x0200, true); // RES_TABLE_PACKAGE_TYPE
  pkgDv.setUint16(2, pkgHeaderSize, true);
  pkgDv.setUint32(4, pkgChunkSize, true);
  pkgDv.setUint32(8, 0x7f, true); // package id
  const pkgName = "dev.kardenge.sampleapp";
  for (let i = 0; i < pkgName.length; i++) {
    pkgDv.setUint16(12 + i * 2, pkgName.charCodeAt(i), true);
  }
  pkgDv.setUint32(268, pkgHeaderSize, true); // typeStrings offset
  pkgDv.setUint32(272, 1, true); // lastPublicType
  pkgDv.setUint32(276, pkgHeaderSize + typeStrings.length, true); // keyStrings offset
  pkgDv.setUint32(280, 1, true); // lastPublicKey
  pkgBuf.set(typeStrings, pkgHeaderSize);
  pkgBuf.set(keyStrings, pkgHeaderSize + typeStrings.length);

  const totalSize = 12 + globalPool.length + pkgChunkSize;
  const out = new Uint8Array(totalSize);
  const dv = new DataView(out.buffer);
  dv.setUint16(0, 0x0002, true); // RES_TABLE_TYPE
  dv.setUint16(2, 12, true);
  dv.setUint32(4, totalSize, true);
  dv.setUint32(8, 1, true); // packageCount
  out.set(globalPool, 12);
  out.set(pkgBuf, 12 + globalPool.length);
  return out;
}

function buildSampleDex(): Uint8Array {
  // Sorted lexicographically as required by DEX spec
  const strings = [
    "<init>",
    "Landroidx/appcompat/app/AppCompatActivity;",
    "Ldev/kardenge/sampleapp/MainActivity;",
    "Ldev/kardenge/sampleapp/SyncService;",
    "Ljava/lang/Object;",
    "Ljava/lang/String;",
    "MainActivity.kt",
    "SyncService.kt",
    "V",
    "appEndpoint",
    "https://api.kardengeconvertapk.vercel.app/v1/status",
    "onCreate",
    "syncPayload",
  ];
  const sIdx = (s: string) => strings.indexOf(s);

  // type_ids: indices into strings
  const typeStrings = [
    "Landroidx/appcompat/app/AppCompatActivity;",
    "Ldev/kardenge/sampleapp/MainActivity;",
    "Ldev/kardenge/sampleapp/SyncService;",
    "Ljava/lang/Object;",
    "Ljava/lang/String;",
    "V",
  ];
  const tIdx = (s: string) => typeStrings.indexOf(s);

  // proto_ids: 1 proto ()V
  const protoCount = 1;
  // field_ids: MainActivity.appEndpoint:String
  const fieldCount = 1;
  // method_ids: 0: Object.<init>()V, 1: MainActivity.onCreate()V, 2: SyncService.syncPayload()V
  const methodCount = 3;
  // class_defs: 0: MainActivity, 1: SyncService
  const classCount = 2;

  const headerSize = 112;
  const stringIdsOff = headerSize;
  const typeIdsOff = stringIdsOff + strings.length * 4;
  const protoIdsOff = typeIdsOff + typeStrings.length * 4;
  const fieldIdsOff = protoIdsOff + protoCount * 12;
  const methodIdsOff = fieldIdsOff + fieldCount * 8;
  const classDefsOff = methodIdsOff + methodCount * 8;

  let dataCursor = classDefsOff + classCount * 32;
  const dataChunks: number[] = [];
  const pushBytes = (arr: number[]) => {
    const start = dataCursor;
    dataChunks.push(...arr);
    dataCursor += arr.length;
    return start;
  };
  const align4 = () => {
    while (dataCursor % 4 !== 0) {
      dataChunks.push(0);
      dataCursor += 1;
    }
  };

  // Write string data items
  const utf8 = new TextEncoder();
  const stringOffsets: number[] = [];
  for (const s of strings) {
    const bytes = Array.from(utf8.encode(s));
    const off = pushBytes([...encodeUleb128(s.length), ...bytes, 0]);
    stringOffsets.push(off);
  }
  align4();

  // code_item for MainActivity.onCreate()V
  // const-string v0, "https://api.kardengeconvertapk.vercel.app/v1/status" (0x1a, reg=0, strIdx)
  // invoke-virtual {v1}, SyncService->syncPayload()V (0x6e, count=1, methodIdx=2)
  // return-void (0x0e)
  const onCreateInsns = [
    0x001a,
    sIdx("https://api.kardengeconvertapk.vercel.app/v1/status"),
    0x106e,
    2,
    0x0001,
    0x000e,
  ];
  const onCreateCodeOff = pushBytes([
    ...encodeU16(2), // registersSize
    ...encodeU16(1), // insSize
    ...encodeU16(1), // outsSize
    ...encodeU16(0), // triesSize
    ...encodeU32(0), // debugInfoOff
    ...encodeU32(onCreateInsns.length),
    ...onCreateInsns.flatMap(encodeU16),
  ]);
  align4();

  // code_item for SyncService.syncPayload()V
  // return-void
  const syncCodeOff = pushBytes([
    ...encodeU16(1),
    ...encodeU16(1),
    ...encodeU16(0),
    ...encodeU16(0),
    ...encodeU32(0),
    ...encodeU32(1),
    ...encodeU16(0x000e),
  ]);
  align4();

  // class_data_item for MainActivity: 1 static field (appEndpoint), 0 instance fields, 0 direct, 1 virtual (onCreate)
  const mainClassDataOff = pushBytes([
    ...encodeUleb128(1), // static_fields_size
    ...encodeUleb128(0), // instance_fields_size
    ...encodeUleb128(0), // direct_methods_size
    ...encodeUleb128(1), // virtual_methods_size
    // field 0 (diff=0, access=public static final 0x19)
    ...encodeUleb128(0),
    ...encodeUleb128(0x19),
    // virtual method 1 (MainActivity.onCreate)
    ...encodeUleb128(1),
    ...encodeUleb128(0x0001), // public
    ...encodeUleb128(onCreateCodeOff),
  ]);

  // class_data_item for SyncService: 0 fields, 0 direct, 1 virtual (syncPayload)
  const syncClassDataOff = pushBytes([
    ...encodeUleb128(0),
    ...encodeUleb128(0),
    ...encodeUleb128(0),
    ...encodeUleb128(1),
    ...encodeUleb128(2),
    ...encodeUleb128(0x0001),
    ...encodeUleb128(syncCodeOff),
  ]);
  align4();

  // map_list (required by strict DEX readers like jadx & dexlib2/apktool)
  const mapItems: Array<[number, number, number]> = [
    [0x0000, 1, 0], // TYPE_HEADER_ITEM
    [0x0001, strings.length, stringIdsOff], // TYPE_STRING_ID_ITEM
    [0x0002, typeStrings.length, typeIdsOff], // TYPE_TYPE_ID_ITEM
    [0x0003, protoCount, protoIdsOff], // TYPE_PROTO_ID_ITEM
    [0x0004, fieldCount, fieldIdsOff], // TYPE_FIELD_ID_ITEM
    [0x0005, methodCount, methodIdsOff], // TYPE_METHOD_ID_ITEM
    [0x0006, classCount, classDefsOff], // TYPE_CLASS_DEF_ITEM
    [0x2001, 2, onCreateCodeOff], // TYPE_CODE_ITEM
    [0x2002, strings.length, stringOffsets[0]], // TYPE_STRING_DATA_ITEM
    [0x2000, 2, mainClassDataOff], // TYPE_CLASS_DATA_ITEM
  ];
  const mapOff = dataCursor;
  mapItems.push([0x1000, 1, mapOff]); // TYPE_MAP_LIST
  pushBytes([
    ...encodeU32(mapItems.length),
    ...mapItems.flatMap(([type, size, off]) => [
      ...encodeU16(type),
      ...encodeU16(0),
      ...encodeU32(size),
      ...encodeU32(off),
    ]),
  ]);

  const fileSize = dataCursor;
  const out = new Uint8Array(fileSize);
  const dv = new DataView(out.buffer);

  // Header
  const magic = [0x64, 0x65, 0x78, 0x0a, 0x30, 0x33, 0x35, 0x00]; // dex\n035\0
  out.set(magic, 0);
  dv.setUint32(32, fileSize, true);
  dv.setUint32(36, headerSize, true);
  dv.setUint32(40, 0x12345678, true); // ENDIAN_CONSTANT
  dv.setUint32(52, mapOff, true); // map_off
  dv.setUint32(56, strings.length, true);
  dv.setUint32(60, stringIdsOff, true);
  dv.setUint32(64, typeStrings.length, true);
  dv.setUint32(68, typeIdsOff, true);
  dv.setUint32(72, protoCount, true);
  dv.setUint32(76, protoIdsOff, true);
  dv.setUint32(80, fieldCount, true);
  dv.setUint32(84, fieldIdsOff, true);
  dv.setUint32(88, methodCount, true);
  dv.setUint32(92, methodIdsOff, true);
  dv.setUint32(96, classCount, true);
  dv.setUint32(100, classDefsOff, true);
  dv.setUint32(104, dataChunks.length, true);
  dv.setUint32(108, classDefsOff + classCount * 32, true);

  // string_ids
  stringOffsets.forEach((off, i) => dv.setUint32(stringIdsOff + i * 4, off, true));

  // type_ids
  typeStrings.forEach((t, i) => dv.setUint32(typeIdsOff + i * 4, sIdx(t), true));

  // proto_ids: shortyIdx ("V"), returnTypeIdx (tIdx("V")), parametersOff (0)
  dv.setUint32(protoIdsOff, sIdx("V"), true);
  dv.setUint32(protoIdsOff + 4, tIdx("V"), true);
  dv.setUint32(protoIdsOff + 8, 0, true);

  // field_ids: classIdx, typeIdx, nameIdx
  dv.setUint16(fieldIdsOff, tIdx("Ldev/kardenge/sampleapp/MainActivity;"), true);
  dv.setUint16(fieldIdsOff + 2, tIdx("Ljava/lang/String;"), true);
  dv.setUint32(fieldIdsOff + 4, sIdx("appEndpoint"), true);

  // method_ids
  const methods: Array<[string, number, string]> = [
    ["Ljava/lang/Object;", 0, "<init>"],
    ["Ldev/kardenge/sampleapp/MainActivity;", 0, "onCreate"],
    ["Ldev/kardenge/sampleapp/SyncService;", 0, "syncPayload"],
  ];
  methods.forEach(([owner, pIdx, name], i) => {
    const base = methodIdsOff + i * 8;
    dv.setUint16(base, tIdx(owner), true);
    dv.setUint16(base + 2, pIdx, true);
    dv.setUint32(base + 4, sIdx(name), true);
  });

  // class_defs
  const classes: Array<[string, string, string, number]> = [
    [
      "Ldev/kardenge/sampleapp/MainActivity;",
      "Landroidx/appcompat/app/AppCompatActivity;",
      "MainActivity.kt",
      mainClassDataOff,
    ],
    [
      "Ldev/kardenge/sampleapp/SyncService;",
      "Ljava/lang/Object;",
      "SyncService.kt",
      syncClassDataOff,
    ],
  ];
  classes.forEach(([cls, sup, srcFile, dataOff], i) => {
    const base = classDefsOff + i * 32;
    dv.setUint32(base, tIdx(cls), true);
    dv.setUint32(base + 4, 0x0001, true); // public
    dv.setUint32(base + 8, tIdx(sup), true);
    dv.setUint32(base + 12, 0, true);
    dv.setUint32(base + 16, sIdx(srcFile), true);
    dv.setUint32(base + 20, 0, true);
    dv.setUint32(base + 24, dataOff, true);
    dv.setUint32(base + 28, 0, true);
  });

  out.set(dataChunks, classDefsOff + classCount * 32);

  // Compute Adler-32 checksum over bytes [12..end]
  let a = 1;
  let b = 0;
  for (let i = 12; i < out.length; i++) {
    a = (a + out[i]) % 65521;
    b = (b + a) % 65521;
  }
  dv.setUint32(8, ((b << 16) | a) >>> 0, true);

  return out;
}

// Valid 1x1 PNG (electric blue square) for previewing extracted drawable
const SAMPLE_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x08, 0x00, 0x00, 0x00, 0x08,
  0x08, 0x02, 0x00, 0x00, 0x00, 0x4b, 0x6d, 0x29, 0xdc, 0x00, 0x00, 0x00,
  0x18, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x68, 0x4c, 0xfb, 0xcf,
  0xc0, 0x40, 0x12, 0x60, 0x62, 0x60, 0x60, 0x00, 0x02, 0x46, 0x06, 0x00,
  0x2b, 0x9b, 0x03, 0x0e, 0xd4, 0xef, 0x75, 0xa8, 0x00, 0x00, 0x00, 0x00,
  0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

export async function createSampleApkBuffer(): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file("AndroidManifest.xml", buildSampleAxml());
  zip.file("resources.arsc", buildSampleResourcesArsc());
  zip.file("classes.dex", buildSampleDex());
  zip.file("res/mipmap-xxhdpi/ic_launcher.png", SAMPLE_PNG);
  zip.file(
    "res/values/strings.xml",
    '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n  <string name="app_name">Sample Converter Demo</string>\n</resources>\n',
  );
  zip.file(
    "assets/app_config.json",
    JSON.stringify(
      {
        app: "dev.kardenge.sampleapp",
        environment: "production",
        telemetry: false,
        endpoints: ["https://api.kardengeconvertapk.vercel.app/v1/status"],
      },
      null,
      2,
    ),
  );
  zip.file("kotlin/kotlin.kotlin_builtins", new Uint8Array([0x01, 0x02, 0x03]));
  zip.file(
    "META-INF/MANIFEST.MF",
    "Manifest-Version: 1.0\nCreated-By: Android Gradle 8.5.0\n\nName: AndroidManifest.xml\nSHA-256-Digest: demo\n",
  );
  zip.file("META-INF/CERT.RSA", new Uint8Array([0x30, 0x82, 0x01, 0x00]));

  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
