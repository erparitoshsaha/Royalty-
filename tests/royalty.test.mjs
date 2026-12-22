import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import * as XLSXNamespace from "xlsx";
const XLSX = XLSXNamespace.default || XLSXNamespace;
if (typeof XLSX.set_fs === "function") XLSX.set_fs(fs);
import {
  METADATA_HEADERS,
  recordToSourceObject,
} from "../src/schema/metadataSchema.js";
import {
  parseDecimalToScaled,
  formatScaledDecimal,
  scaledToExactString,
} from "../src/utils/decimal.js";
import { parseCsvText, serializeCsv } from "../src/utils/csvParser.js";
import {
  parseAndValidateFile,
  exportRejectedRowsCsv,
} from "../src/utils/importer.js";
import {
  computeAnalytics,
  formatCommaSeparatedNames,
  hydrateAnalytics,
  splitMultiNames,
} from "../src/utils/analytics.js";
import {
  exportWorkbookXlsx,
  exportMetadataCsv,
  exportRoyaltyPdf,
} from "../src/utils/exports.js";
import { filterTransactions } from "../src/utils/filters.js";
import {
  getStorageDbName,
  filterAllowedDatasetForClassification,
  saveDatasetState,
} from "../src/utils/storage.js";
import { createStandaloneServer } from "../server/index.js";
import { createRoyaltyApiMiddleware } from "../server/royaltyApp.js";
import { serializeAnalytics } from "../src/utils/analytics.js";
import {
  computePeriodComparison,
  getPeriodOptions,
  matchesReportingMonth,
  matchesReportingYear,
  parseReportingPeriod,
} from "../src/utils/period.js";

const ROOT = process.cwd();
const REF_CSV_PATH = path.join(ROOT, "public", "Metadata-Format.csv");

function makeFileMock(name, bufferOrStr) {
  const buf = Buffer.isBuffer(bufferOrStr)
    ? bufferOrStr
    : Buffer.from(String(bufferOrStr), "utf8");
  return {
    name,
    text: async () => buf.toString("utf8"),
    arrayBuffer: async () =>
      buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
  };
}

test("decimal arithmetic preserves micro-royalty precision without IEEE-754 drift", () => {
  const a = parseDecimalToScaled("0.00000009");
  const b = parseDecimalToScaled("9e-8");
  assert.equal(a.ok, true);
  assert.equal(b.ok, true);
  assert.equal(a.scaled, b.scaled);
  assert.equal(scaledToExactString(a.scaled), "0.00000009");

  const p1 = parseDecimalToScaled("0.1").scaled;
  const p2 = parseDecimalToScaled("0.2").scaled;
  assert.equal(
    formatScaledDecimal(p1 + p2, { minDecimals: 2, maxDecimals: 8 }),
    "0.30"
  );
  assert.equal(parseDecimalToScaled("not-a-number").ok, false);
});

test("imports all 8,460 records from Metadata-Format.csv and matches independent CSV calculations", async () => {
  const rawText = fs.readFileSync(REF_CSV_PATH, "utf8");
  const rawLines = rawText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const rawHeader = rawLines[0].split(",");
  assert.deepEqual(rawHeader, METADATA_HEADERS);
  const rawRows = rawLines.slice(1).map((l) => l.split(","));
  assert.equal(rawRows.length, 8460);

  const SCALE = 10n ** 12n;
  let indStreams = 0;
  let indRoyalty = 0n;
  const indCountries = new Map();
  const indLabels = new Map();
  const indProductTypes = new Map();
  const indArtists = new Map();
  const indSongs = new Map();

  for (const r of rawRows) {
    const st = Number(r[12]);
    const [intP, fracP = ""] = r[13].trim().split(".");
    const roy = BigInt(intP) * SCALE + BigInt(fracP.padEnd(12, "0").slice(0, 12));
    indStreams += st;
    indRoyalty += roy;
    const add = (m, k) => {
      const cur = m.get(k) || { st: 0, roy: 0n, cnt: 0 };
      cur.st += st;
      cur.roy += roy;
      cur.cnt += 1;
      m.set(k, cur);
    };
    add(indCountries, r[0]);
    add(indLabels, r[1]);
    add(indProductTypes, r[4]);
    add(indArtists, r[8]);
    add(indSongs, `${r[6]}::${r[7]}`);
  }

  const sortDesc = (m) =>
    [...m.entries()].sort((a, b) =>
      a[1].roy > b[1].roy ? -1 : a[1].roy < b[1].roy ? 1 : 0
    );

  const imported = await parseAndValidateFile(
    makeFileMock("Metadata-Format.csv", rawText),
    [],
    "replace"
  );
  assert.equal(imported.totalRecords, 8460);
  assert.equal(imported.validCount, 8460);
  assert.equal(imported.invalidCount, 0);
  assert.equal(imported.duplicateCount, 0);
  assert.equal(imported.upcScientificCount, 8422);
  assert.equal(imported.upcEmptyCount, 38);
  assert.deepEqual(imported.emptyColumns, [
    "Language",
    "Genre",
    "Mood",
    "Release Date",
    "Royalty Month",
    "DSP (Platform)",
    "DSP ID",
  ]);

  const analytics = computeAnalytics(imported.validRecords);
  assert.equal(analytics.recordCount, 8460);
  assert.equal(analytics.totalStreams, indStreams);
  assert.equal(analytics.totalStreams, 1208059);
  assert.equal(analytics.totalRoyaltyScaled, indRoyalty);
  assert.equal(scaledToExactString(analytics.totalRoyaltyScaled), "57151.4283465");

  // Dimensions & empty fields
  assert.equal(analytics.byCountry.length, 150);
  assert.equal(analytics.byLabel.length, 70);
  assert.equal(analytics.byUserId.length, 69);
  assert.equal(analytics.byProductType.length, 68);
  assert.equal(analytics.byTrack.length, 426);
  assert.equal(analytics.byArtist.length, 265);
  assert.equal(analytics.byComposer.length, 277);
  assert.equal(analytics.byAlbum.length, 406);
  assert.equal(analytics.byDsp.length, 0);
  assert.equal(analytics.byLanguage.length, 0);
  assert.equal(analytics.byGenre.length, 0);
  assert.equal(analytics.byMood.length, 0);
  assert.equal(analytics.byRoyaltyMonth.length, 0);

  // Identifiers preserved as strings
  for (const r of imported.validRecords) {
    assert.equal(typeof r.upc, "string");
    assert.equal(typeof r.isrc, "string");
  }

  // Top 10 match across every ranked dimension
  const topCountries = sortDesc(indCountries);
  const topLabels = sortDesc(indLabels);
  const topPts = sortDesc(indProductTypes);
  const topArtists = sortDesc(indArtists);
  const topSongs = sortDesc(indSongs);

  for (let i = 0; i < 10; i++) {
    assert.equal(analytics.byCountry[i].code, topCountries[i][0]);
    assert.equal(analytics.byCountry[i].royaltyScaled, topCountries[i][1].roy);
    assert.equal(analytics.byCountry[i].streams, topCountries[i][1].st);

    assert.equal(analytics.byLabel[i].name, topLabels[i][0]);
    assert.equal(analytics.byLabel[i].royaltyScaled, topLabels[i][1].roy);

    assert.equal(analytics.byProductType[i].code, topPts[i][0]);
    assert.equal(analytics.byProductType[i].royaltyScaled, topPts[i][1].roy);

    assert.equal(analytics.byArtist[i].name, topArtists[i][0]);
    assert.equal(analytics.byArtist[i].royaltyScaled, topArtists[i][1].roy);
    assert.equal(analytics.byArtist[i].streams, topArtists[i][1].st);

    assert.equal(
      `${analytics.byTrack[i].isrc}::${analytics.byTrack[i].song}`,
      topSongs[i][0]
    );
    assert.equal(analytics.byTrack[i].royaltyScaled, topSongs[i][1].roy);
    assert.equal(analytics.byTrack[i].streams, topSongs[i][1].st);
  }
});

test("validates rows, flags duplicates using 21-field key, and preserves distinct payouts", async () => {
  const dirtyCsv = [
    METADATA_HEADERS.join(","),
    "IN,3300 Records,True Knock Industries Pvt. Ltd.,3300 Records,A,8.91E+12,INK542407105,Sabata,God's Armour,Jimmy Nyondo,Sabata,Jimmy Nyondo,1,0.0209264,,,,,,,",
    // Same track metadata, different Royalty -> distinct valid transaction
    "IN,3300 Records,True Knock Industries Pvt. Ltd.,3300 Records,A,8.91E+12,INK542407105,Sabata,God's Armour,Jimmy Nyondo,Sabata,Jimmy Nyondo,1,0.0500000,,,,,,,",
    // Exact 21-field duplicate -> caught as duplicate
    "IN,3300 Records,True Knock Industries Pvt. Ltd.,3300 Records,A,8.91E+12,INK542407105,Sabata,God's Armour,Jimmy Nyondo,Sabata,Jimmy Nyondo,1,0.0209264,,,,,,,",
    // Invalid row -> bad country, decimal stream, negative royalty
    "INVALID,3300 Records,True Knock Industries Pvt. Ltd.,3300 Records,A,8.91E+12,INK542407105,Sabata,God's Armour,Jimmy Nyondo,Sabata,Jimmy Nyondo,1.5,-2.0,,,,,,,",
  ].join("\n");

  const res = await parseAndValidateFile(makeFileMock("dirty.csv", dirtyCsv), [], "replace");
  assert.equal(res.totalRecords, 4);
  assert.equal(res.validCount, 2);
  assert.equal(res.duplicateCount, 1);
  assert.equal(res.invalidCount, 1);
  assert.equal(res.rejectedRows.length, 2);

  // Append mode against existing records detects overlap
  const appendRes = await parseAndValidateFile(
    makeFileMock("dirty.csv", dirtyCsv),
    res.validRecords,
    "append"
  );
  assert.equal(appendRes.validCount, 0);
  assert.equal(appendRes.duplicateCount, 3);
  assert.equal(appendRes.invalidCount, 1);
});

test("populates DSP, Language, Genre, Mood, and Royalty Month dynamically when provided", async () => {
  const populatedCsv = [
    METADATA_HEADERS.join(","),
    "IN,Label A,User A,UID 1,A,8910000000001,INK54AUDIT01,Song 1,Artist 1,Comp 1,Alb 1,Prod 1,100,10.25,Hindi,Pop,Upbeat,2026-01-15,2026-10,Spotify,DSP-1",
    "US,Label B,User A,UID 2,P,8910000000002,INK54AUDIT02,Song 2,Artist 2,Comp 2,Alb 1,Prod 2,50,14.75,English,Indie,Calm,2026-02-10,2026-11,Apple Music,DSP-2",
  ].join("\n");

  const res = await parseAndValidateFile(makeFileMock("populated.csv", populatedCsv), [], "replace");
  assert.equal(res.validCount, 2);
  const analytics = computeAnalytics(res.validRecords);
  assert.equal(analytics.byDsp.length, 2);
  assert.equal(analytics.byLanguage.length, 2);
  assert.equal(analytics.byGenre.length, 2);
  assert.equal(analytics.byMood.length, 2);
  assert.equal(analytics.byRoyaltyMonth.length, 2);
  assert.equal(analytics.byAlbum[0].artists, "Artist 1, Artist 2");
});

test("supports 21-column and legacy 8-column Excel imports and full filtered exports", async () => {
  const rawText = fs.readFileSync(REF_CSV_PATH, "utf8");
  const imported = await parseAndValidateFile(
    makeFileMock("Metadata-Format.csv", rawText),
    [],
    "replace"
  );

  // Filter Country=IN & Product Type=A
  const filtered = imported.validRecords.filter(
    (r) => r.country === "IN" && r.productType === "A"
  );
  assert.equal(filtered.length, 260);
  const filteredAnalytics = computeAnalytics(filtered);
  assert.equal(filteredAnalytics.totalStreams, 75190);
  assert.equal(scaledToExactString(filteredAnalytics.totalRoyaltyScaled), "3019.52418734");

  // CSV serialization preserves all 21 headers & scientific upc
  const csvOut = serializeCsv(
    METADATA_HEADERS,
    filtered.map(recordToSourceObject)
  );
  const csvGrid = parseCsvText(csvOut);
  assert.equal(csvGrid.length, 261);
  assert.deepEqual(csvGrid[0].cells, METADATA_HEADERS);
  assert.equal(csvGrid[1].cells[5], "8.91E+12");

  // Legacy 8-column Excel mapping works without breaking 21-col pipeline
  const legacyWs = XLSX.utils.json_to_sheet([
    {
      "Transaction ID": "TKD-9001",
      "Transaction Date": "2026-11-17",
      Country: "India",
      "Country Code": "IN",
      "Royalty Type": "A",
      "Royalty Amount": 42.5,
      Currency: "INR",
      "Transaction Status": "Approved",
    },
  ]);
  const legacyWb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(legacyWb, legacyWs, "Sheet1");
  const legacyBuf = XLSX.write(legacyWb, { type: "buffer", bookType: "xlsx" });
  const legacyRes = await parseAndValidateFile(
    makeFileMock("legacy.xlsx", legacyBuf),
    [],
    "replace"
  );
  assert.equal(legacyRes.legacyMapped, true);
  assert.equal(legacyRes.validCount, 1);

  // Verify browser export functions execute cleanly with mocked DOM anchors in temp dir
  const downloads = [];
  const prevUrlCreate = globalThis.URL.createObjectURL;
  const prevUrlRevoke = globalThis.URL.revokeObjectURL;
  const prevDoc = globalThis.document;
  globalThis.URL.createObjectURL = (blob) => {
    downloads.push({ blob });
    return "blob:test";
  };
  globalThis.URL.revokeObjectURL = () => {};
  globalThis.document = {
    createElement: () => ({ href: "", download: "", click() {} }),
  };
  const tmpDir = fs.mkdtempSync(path.join(ROOT, ".tmp-test-"));
  const prevCwd = process.cwd();
  try {
    process.chdir(tmpDir);
    exportMetadataCsv({ rows: filtered });
    exportRoyaltyPdf({
      analytics: filteredAnalytics,
      datasetInfo: {
        sourceType: "demo-fixture",
        isDemo: true,
        label: "DEMO / SAMPLE DATA ONLY (Dev Fixture)",
        fileName: "Metadata-Format.csv",
      },
      filterSummary: "Country=IN | Product Type=A",
    });
    exportWorkbookXlsx({
      rows: filtered,
      analytics: filteredAnalytics,
      datasetInfo: {
        sourceType: "demo-fixture",
        isDemo: true,
        label: "DEMO / SAMPLE DATA ONLY (Dev Fixture)",
        fileName: "Metadata-Format.csv",
      },
      filterSummary: "Country=IN | Product Type=A",
    });
    exportRejectedRowsCsv(
      await parseAndValidateFile(
        makeFileMock(
          "err.csv",
          `${METADATA_HEADERS.join(",")}\nBAD,L,U,UID,A,,ISRC1,S,Art,,,,1,1,,,,,,,`
        ),
        [],
        "replace"
      )
    );
    assert.ok(downloads.length >= 2);
    assert.ok(fs.existsSync(path.join(tmpDir, "TKD_Royalty_Report.pdf")));
    assert.ok(fs.existsSync(path.join(tmpDir, "TKD_Royalty_Report.xlsx")));
    const wbCheck = XLSX.readFile(path.join(tmpDir, "TKD_Royalty_Report.xlsx"));
    assert.deepEqual(wbCheck.SheetNames, [
      "Summary",
      "Country Breakdown",
      "Label Breakdown",
      "Product Type Breakdown",
      "Track Breakdown",
      "Transactions",
    ]);
    const summaryOut = XLSX.utils.sheet_to_json(wbCheck.Sheets.Summary, {
      defval: "",
      raw: false,
    });
    assert.match(String(summaryOut[0].Value || ""), /DEMO WORKING DATASET/);
    const txOut = XLSX.utils.sheet_to_json(wbCheck.Sheets.Transactions, {
      defval: "",
      raw: false,
    });
    assert.equal(txOut.length, 260);
    assert.equal(txOut[0].upc, "8.91E+12");
  } finally {
    process.chdir(prevCwd);
    fs.rmSync(tmpDir, { recursive: true, force: true });
    globalThis.URL.createObjectURL = prevUrlCreate;
    globalThis.URL.revokeObjectURL = prevUrlRevoke;
    globalThis.document = prevDoc;
  }
});

test("maintains active 8,460 demo CSV while separating demo and production storage classifications", async () => {
  assert.equal(
    fs.existsSync(path.join(ROOT, "public", "Metadata-Format.csv")),
    true,
    "Active 8,460-record Metadata-Format.csv must be restored in public/"
  );

  assert.notEqual(getStorageDbName("demo"), getStorageDbName("production"));
  assert.equal(
    filterAllowedDatasetForClassification({ isDemo: true, records: [{}] }, "production"),
    null
  );
  assert.equal(
    filterAllowedDatasetForClassification(
      { dataClassification: "demo", records: [{}] },
      "production"
    ),
    null
  );
  assert.ok(
    filterAllowedDatasetForClassification({ isDemo: true, records: [{}] }, "demo")
  );

  await assert.rejects(
    () =>
      saveDatasetState(
        { sourceType: "demo-working", isDemo: true, records: [] },
        { classification: "production" }
      ),
    /Blocked.*production/i
  );
});

test("enforces multi-user Admin/User RBAC, User ID scoping, mapping conflicts, and clean production replacement on backend HTTP server", async () => {
  const tmpDir = fs.mkdtempSync(path.join(ROOT, ".tmp-srv-"));
  const storeFilePath = path.join(tmpDir, "tkd-store.json");
  const srv = createStandaloneServer({
    storeFilePath,
    csvFixturePath: REF_CSV_PATH,
  });

  await new Promise((resolve) => srv.listen(0, "127.0.0.1", resolve));
  const { port } = srv.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  async function apiReq(reqPath, { method = "GET", cookie = "", body } = {}) {
    const res = await fetch(`${baseUrl}${reqPath}`, {
      method,
      headers: {
        ...(cookie ? { Cookie: cookie } : {}),
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const setCookie = res.headers.get("set-cookie");
    const nextCookie = setCookie ? setCookie.split(";")[0] : cookie;
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { status: res.status, json, text, cookie: nextCookie };
  }

  try {
    // 1. Health shows all 8,460 demo records restored on startup
    const health = await apiReq("/api/health");
    assert.equal(health.status, 200);
    assert.equal(health.json.totalRecords, 8460);
    assert.equal(health.json.datasetMeta.isDemo, true);
    assert.equal(health.json.datasetMeta.dataClassification, "demo");

    // 2. Unauthenticated requests blocked with 401
    assert.equal((await apiReq("/api/royalty/summary")).status, 401);
    assert.equal((await apiReq("/api/royalty/transactions")).status, 401);
    assert.equal((await apiReq("/api/royalty/export/csv")).status, 401);
    assert.equal((await apiReq("/api/admin/users")).status, 401);

    // 3. Admin login gets all 8,460 rows + exact totals + filter matching
    const adminLogin = await apiReq("/api/auth/login", {
      method: "POST",
      body: { identifier: "admin@tkd.dev", password: "AdminDemo#2026" },
    });
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.json.user.role, "ADMIN");
    const adminCookie = adminLogin.cookie;

    const adminSum = await apiReq("/api/royalty/summary", { cookie: adminCookie });
    assert.equal(adminSum.status, 200);
    assert.equal(adminSum.json.authorizedCount, 8460);
    assert.equal(adminSum.json.analytics.recordCount, 8460);
    assert.equal(adminSum.json.analytics.totalStreams, 1208059);
    assert.equal(adminSum.json.analytics.totalRoyaltyScaled, "57151428346500000");

    const adminTx = await apiReq("/api/royalty/transactions?country=IN&productType=A&page=1&pageSize=15", {
      cookie: adminCookie,
    });
    assert.equal(adminTx.status, 200);
    assert.equal(adminTx.json.totalRows, 260);
    assert.equal(adminTx.json.rows.length, 15);

    // Verify shared filterTransactions agrees
    const csvExport = await apiReq("/api/royalty/export/csv?country=IN&productType=A", {
      cookie: adminCookie,
    });
    assert.equal(csvExport.status, 200);
    assert.equal(parseCsvText(csvExport.text).length, 261);

    // 4. User A ("HR Music") strict scoping + cross-user & admin blocking
    const userALogin = await apiReq("/api/auth/login", {
      method: "POST",
      body: { identifier: "user1@tkd.dev", password: "UserDemo#2026" },
    });
    assert.equal(userALogin.status, 200);
    assert.equal(userALogin.json.user.role, "USER");
    const userACookie = userALogin.cookie;

    const userASum = await apiReq("/api/royalty/summary", { cookie: userACookie });
    assert.equal(userASum.status, 200);
    assert.equal(userASum.json.authorizedCount, 867);
    assert.equal(userASum.json.analytics.recordCount, 867);
    assert.equal(userASum.json.analytics.totalStreams, 336805);
    assert.equal(userASum.json.analytics.totalRoyaltyScaled, "14135077301110000");
    assert.deepEqual(userASum.json.filterOptions.userIds, ["HR Music"]);
    assert.equal(userASum.json.totalDatasetCount, undefined);

    // Attempting to view User B's User ID or call Admin routes returns 403
    assert.equal(
      (await apiReq("/api/royalty/summary?userId=True%20Knock%20Digital", { cookie: userACookie })).status,
      403
    );
    assert.equal(
      (await apiReq("/api/royalty/transactions?userId=True%20Knock%20Digital", { cookie: userACookie })).status,
      403
    );
    assert.equal(
      (await apiReq("/api/royalty/export/csv?userId=True%20Knock%20Digital", { cookie: userACookie })).status,
      403
    );
    assert.equal((await apiReq("/api/admin/users", { cookie: userACookie })).status, 403);
    assert.equal(
      (await apiReq("/api/admin/dataset/restore-demo", { method: "POST", cookie: userACookie })).status,
      403
    );

    // 5. Unmapped user receives 0 rows & UNMAPPED_PENDING
    const pendingLogin = await apiReq("/api/auth/login", {
      method: "POST",
      body: { identifier: "pending@tkd.dev", password: "UserDemo#2026" },
    });
    const pendingSum = await apiReq("/api/royalty/summary", { cookie: pendingLogin.cookie });
    assert.equal(pendingSum.status, 200);
    assert.equal(pendingSum.json.mappingStatus, "UNMAPPED_PENDING");
    assert.equal(pendingSum.json.authorizedCount, 0);
    assert.equal(pendingSum.json.analytics.recordCount, 0);

    // 6. Admin prevents accidental duplicate User ID assignment unless confirmed, creates dev user
    const dupRes = await apiReq("/api/admin/users", {
      method: "POST",
      cookie: adminCookie,
      body: {
        email: "newpartner@tkd.dev",
        displayName: "New Dev Partner",
        password: "Partner#2026",
        role: "USER",
        mappedUserIds: ["HR Music"],
      },
    });
    assert.equal(dupRes.status, 409);

    const createOk = await apiReq("/api/admin/users", {
      method: "POST",
      cookie: adminCookie,
      body: {
        email: "newpartner@tkd.dev",
        displayName: "New Dev Partner",
        password: "Partner#2026",
        role: "USER",
        mappedUserIds: ["Chaman Lehri Productions"],
      },
    });
    assert.equal(createOk.status, 201);

    const partnerLogin = await apiReq("/api/auth/login", {
      method: "POST",
      body: { identifier: "newpartner@tkd.dev", password: "Partner#2026" },
    });
    const partnerSum = await apiReq("/api/royalty/summary", { cookie: partnerLogin.cookie });
    assert.equal(partnerSum.json.authorizedCount, 416);
    assert.equal(partnerSum.json.analytics.totalStreams, 29061);

    // Admin inspects individual user analytics cleanly
    const indAnalytics = await apiReq(
      `/api/admin/users/${encodeURIComponent(createOk.json.user.id)}/analytics`,
      { cookie: adminCookie }
    );
    assert.equal(indAnalytics.status, 200);
    assert.equal(indAnalytics.json.recordCount, 416);
    assert.equal(indAnalytics.json.analytics.totalStreams, 29061);

    // User workbook export returns strictly authorized rows
    const userWb = await apiReq("/api/royalty/export/workbook-data", {
      cookie: partnerLogin.cookie,
    });
    assert.equal(userWb.status, 200);
    assert.equal(userWb.json.rows.length, 416);

    // Deactivating user immediately blocks existing cookie & subsequent login
    const deactRes = await apiReq(
      `/api/admin/users/${encodeURIComponent(createOk.json.user.id)}`,
      {
        method: "PATCH",
        cookie: adminCookie,
        body: { status: "DEACTIVATED" },
      }
    );
    assert.equal(deactRes.status, 200);
    assert.equal(
      (await apiReq("/api/royalty/summary", { cookie: partnerLogin.cookie })).status,
      401
    );
    assert.equal(
      (
        await apiReq("/api/auth/login", {
          method: "POST",
          body: { identifier: "newpartner@tkd.dev", password: "Partner#2026" },
        })
      ).status,
      403
    );

    // Access request intake + admin review workflow
    const accessReq = await apiReq("/api/auth/request-access", {
      method: "POST",
      body: {
        name: "External Test",
        email: "external@tkd.dev",
        requestedUserIdNote: "Crowd On Street",
      },
    });
    assert.equal(accessReq.status, 201);
    const resolveReq = await apiReq(
      `/api/admin/access-requests/${encodeURIComponent(accessReq.json.request.id)}/resolve`,
      {
        method: "POST",
        cookie: adminCookie,
        body: { decision: "APPROVE", mappedUserIds: ["Crowd On Street"] },
      }
    );
    assert.equal(resolveReq.status, 200);
    assert.equal(resolveReq.json.createdUser.email, "external@tkd.dev");

    // 7. Preview + Reject mixing production & demo on append; allow clean replace & restore-demo
    const prodCsv = [
      METADATA_HEADERS.join(","),
      "IN,Prod Label,Prod Co,PROD-UID-1,A,8910000000001,INPROD0001,Prod Song,Prod Artist,,,,500,125.50,,,,,,,",
    ].join("\n");

    const previewRes = await apiReq("/api/admin/dataset/preview", {
      method: "POST",
      cookie: adminCookie,
      body: {
        fileName: "prod.csv",
        csvText: prodCsv,
        importMode: "replace",
        dataClassification: "production",
      },
    });
    assert.equal(previewRes.status, 200);
    assert.equal(previewRes.json.validCount, 1);

    const mixErr = await apiReq("/api/admin/dataset/import", {
      method: "POST",
      cookie: adminCookie,
      body: {
        fileName: "prod.csv",
        csvText: prodCsv,
        importMode: "append",
        dataClassification: "production",
      },
    });
    assert.equal(mixErr.status, 400);

    const prodReplace = await apiReq("/api/admin/dataset/import", {
      method: "POST",
      cookie: adminCookie,
      body: {
        fileName: "prod.csv",
        csvText: prodCsv,
        importMode: "replace",
        dataClassification: "production",
      },
    });
    assert.equal(prodReplace.status, 200);
    assert.equal(prodReplace.json.totalRecords, 1);
    assert.equal(prodReplace.json.datasetMeta.isDemo, false);
    assert.equal(prodReplace.json.datasetMeta.dataClassification, "production");

    // Dev quick sign-in automatically disables under production dataset classification
    const devQuickBlocked = await apiReq("/api/auth/dev-session", {
      method: "POST",
      body: { email: "admin@tkd.dev" },
    });
    assert.equal(devQuickBlocked.status, 403);

    // Restore all 8,460 demo rows cleanly without code edits or rebuild
    const restored = await apiReq("/api/admin/dataset/restore-demo", {
      method: "POST",
      cookie: adminCookie,
    });
    assert.equal(restored.status, 200);
    assert.equal(restored.json.totalRecords, 8460);
    assert.equal(restored.json.datasetMeta.isDemo, true);

    const sampleFilterCheck = filterTransactions(
      (await parseAndValidateFile(makeFileMock("Metadata-Format.csv", fs.readFileSync(REF_CSV_PATH, "utf8")), [], "replace")).validRecords,
      { userId: "Chaman Lehri Productions" }
    );
    assert.equal(sampleFilterCheck.length, 416);

    // 8. Chunked workbook-data fetches all 8,460 rows without payload overflow (clamped safely <= 2500/chunk)
    let offset = 0;
    let totalFetched = 0;
    let seenFirstAnalytics = false;
    while (true) {
      const chunk = await apiReq(`/api/royalty/export/workbook-data?offset=${offset}&limit=2500`, {
        cookie: adminCookie,
      });
      assert.equal(chunk.status, 200);
      assert.equal(chunk.json.totalRows, 8460);
      if (offset === 0) {
        assert.ok(chunk.json.analytics);
        seenFirstAnalytics = true;
      } else {
        assert.equal(chunk.json.analytics, undefined);
      }
      totalFetched += chunk.json.rows.length;
      offset += chunk.json.rows.length;
      if (chunk.json.rows.length === 0 || offset >= chunk.json.totalRows) break;
    }
    assert.equal(seenFirstAnalytics, true);
    assert.equal(totalFetched, 8460);
  } finally {
    await new Promise((resolve) => srv.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("handles Vercel rewrite query (__apiPath) and pre-parsed req.body payloads cleanly", async () => {
  const prevVercel = process.env.VERCEL;
  process.env.VERCEL = "1";
  const tmpDir = fs.mkdtempSync(path.join(ROOT, ".tmp-vercel-"));
  const handler = createRoyaltyApiMiddleware({
    storeFilePath: path.join(tmpDir, "vercel-store.json"),
    csvFixturePath: REF_CSV_PATH,
  });

  function invokeMock({ url, method = "GET", headers = {}, body }) {
    return new Promise((resolve) => {
      const outHeaders = {};
      const req = { url, method, headers, body };
      const res = {
        statusCode: 200,
        setHeader(k, v) {
          outHeaders[k.toLowerCase()] = v;
        },
        end(chunk) {
          const text = chunk ? String(chunk) : "";
          let json = null;
          try {
            json = JSON.parse(text);
          } catch {
            json = null;
          }
          resolve({ status: res.statusCode, headers: outHeaders, json, text });
        },
      };
      handler(req, res);
    });
  }

  try {
    // Rewritten session URL works as Vercel passes ?__apiPath=auth/session
    const sess = await invokeMock({
      url: "/api/index.js?__apiPath=auth/session",
      method: "GET",
      headers: { host: "royalty-demo.vercel.app", "x-forwarded-proto": "https" },
    });
    assert.equal(sess.status, 200);
    assert.equal(sess.json.storageMode, "vercel-ephemeral");
    assert.equal(sess.json.devAccounts.length, 9);
    assert.equal(sess.json.datasetMeta.summary.validCount, 8460);

    // Pre-parsed req.body object works on Vercel @vercel/node POST login
    const login = await invokeMock({
      url: "/api/index.js?__apiPath=auth/login",
      method: "POST",
      headers: { host: "royalty-demo.vercel.app", "x-forwarded-proto": "https" },
      body: { identifier: "admin@tkd.dev", password: "AdminDemo#2026" },
    });
    assert.equal(login.status, 200);
    assert.equal(login.json.user.role, "ADMIN");
    const cookie = String(login.headers["set-cookie"] || "").split(";")[0];
    assert.match(String(login.headers["set-cookie"] || ""), /Secure/);

    // Rewritten royalty summary with query params preserves country=IN & returns scoped totals
    const sum = await invokeMock({
      url: "/api/index.js?__apiPath=royalty/summary&country=IN&productType=A",
      method: "GET",
      headers: { cookie, host: "royalty-demo.vercel.app" },
    });
    assert.equal(sum.status, 200);
    assert.equal(sum.json.matchedCount, 260);
    assert.equal(sum.json.analytics.totalStreams, 75190);
    assert.equal(typeof serializeAnalytics(computeAnalytics([])).totalRoyaltyScaled, "string");
  } finally {
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("parses reporting periods accurately without fabricating empty dates and computes monthly/yearly USER reports cleanly on backend", async () => {
  // 1. Unit checks for parseReportingPeriod & comparisons
  assert.equal(parseReportingPeriod(""), null);
  assert.equal(parseReportingPeriod("   "), null);

  const p1 = parseReportingPeriod("2026-10");
  assert.equal(p1.periodKey, "2026-10");
  assert.equal(p1.year, "2026");
  assert.equal(p1.monthNum, 10);
  assert.equal(p1.label, "October 2026");

  const p2 = parseReportingPeriod("Oct 2025");
  assert.equal(p2.periodKey, "2025-10");
  assert.equal(p2.year, "2025");
  assert.equal(p2.monthNum, 10);

  const p3 = parseReportingPeriod("02/2026");
  assert.equal(p3.periodKey, "2026-02");
  assert.equal(p3.label, "February 2026");

  const opts = getPeriodOptions([
    { royaltyMonth: "2026-02" },
    { royaltyMonth: "2025-11" },
    { royaltyMonth: "" },
    { royaltyMonth: "Jan 2026" },
  ]);
  assert.deepEqual(opts.years, ["2025", "2026"]);
  assert.deepEqual(
    opts.months.map((m) => m.periodKey),
    ["2025-11", "2026-01", "2026-02"]
  );
  assert.equal(matchesReportingYear("2026-02", "2026"), true);
  assert.equal(matchesReportingYear("", "2026"), false);
  assert.equal(matchesReportingMonth("Feb 2026", "2026-02"), true);

  const cmp = computePeriodComparison(150n * 10n ** 12n, 100n * 10n ** 12n, 300, 200);
  assert.equal(cmp.royaltyDiffScaled, 50n * 10n ** 12n);
  assert.equal(cmp.royaltyChangePct, 50);
  assert.equal(cmp.streamsDiff, 100);
  assert.equal(cmp.streamsChangePct, 50);

  // 2. Backend HTTP tests: empty periods in demo CSV vs populated multi-year CSV
  const tmpDir = fs.mkdtempSync(path.join(ROOT, ".tmp-periods-"));
  const srv = createStandaloneServer({
    storeFilePath: path.join(tmpDir, "periods-store.json"),
    csvFixturePath: REF_CSV_PATH,
  });
  await new Promise((resolve) => srv.listen(0, "127.0.0.1", resolve));
  const { port } = srv.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  async function apiReq(reqPath, { method = "GET", cookie = "", body } = {}) {
    const res = await fetch(`${baseUrl}${reqPath}`, {
      method,
      headers: {
        ...(cookie ? { Cookie: cookie } : {}),
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const setCookie = res.headers.get("set-cookie");
    const nextCookie = setCookie ? setCookie.split(";")[0] : cookie;
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { status: res.status, json, text, cookie: nextCookie };
  }

  try {
    const adminLogin = await apiReq("/api/auth/login", {
      method: "POST",
      body: { identifier: "admin@tkd.dev", password: "AdminDemo#2026" },
    });
    const adminCookie = adminLogin.cookie;

    const user1Login = await apiReq("/api/auth/login", {
      method: "POST",
      body: { identifier: "user1@tkd.dev", password: "UserDemo#2026" },
    });
    const user1Cookie = user1Login.cookie;

    // Demo CSV has empty Royalty Month -> backend honestly reports hasReportingPeriod: false
    const demoPeriodRes = await apiReq("/api/royalty/period-analytics?mode=monthly", {
      cookie: user1Cookie,
    });
    assert.equal(demoPeriodRes.status, 200);
    assert.equal(demoPeriodRes.json.hasReportingPeriod, false);
    assert.deepEqual(demoPeriodRes.json.availableMonths, []);
    assert.deepEqual(demoPeriodRes.json.availableYears, []);

    // Import multi-year, multi-month CSV covering HR Music (user1) and True Knock Digital (user2)
    const multiPeriodCsv = [
      METADATA_HEADERS.join(","),
      "IN,HR Music,True Knock Industries Pvt. Ltd.,HR Music,A,8910000000001,INHR202501,Track One,HR Singer,Comp,Debut Album,Prod,100,10.00,,,,2025-11-01,2025-11,,",
      "US,HR Music,True Knock Industries Pvt. Ltd.,HR Music,A,8910000000002,INHR202601,Track Two,HR Singer,Comp,Second Album,Prod,200,20.00,,,,2026-01-05,2026-01,,",
      "IN,HR Music,True Knock Industries Pvt. Ltd.,HR Music,P,8910000000002,INHR202601,Track Two,HR Singer,Comp,Second Album,Prod,300,30.00,,,,2026-01-05,2026-02,,",
      "GB,HR Music,True Knock Industries Pvt. Ltd.,HR Music,A,8910000000003,INHR202602,Track Three,HR Singer,Comp,Second Album,Prod,100,10.00,,,,2026-02-01,2026-02,,",
      // Different user (True Knock Digital) must never appear inside user1's analytics/exports
      "US,TKD Label,TKD Co,True Knock Digital,A,8910000000999,INTKD99999,Other Song,Other Artist,Comp,Other Album,Prod,9999,999.00,,,,2026-02-01,2026-02,,",
    ].join("\n");

    const impRes = await apiReq("/api/admin/dataset/import", {
      method: "POST",
      cookie: adminCookie,
      body: {
        fileName: "multi-period.csv",
        csvText: multiPeriodCsv,
        importMode: "replace",
        dataClassification: "demo",
      },
    });
    assert.equal(impRes.status, 200);
    assert.equal(impRes.json.totalRecords, 5);

    // Verify user1 Monthly Report for Feb 2026 (only HR Music: 30+10=40 royalty, 400 streams vs Jan 2026: 20 royalty, 200 streams)
    const monthlyFeb = await apiReq(
      "/api/royalty/period-analytics?mode=monthly&period=2026-02",
      { cookie: user1Cookie }
    );
    assert.equal(monthlyFeb.status, 200);
    assert.equal(monthlyFeb.json.hasReportingPeriod, true);
    assert.deepEqual(monthlyFeb.json.availableYears, ["2025", "2026"]);
    assert.equal(monthlyFeb.json.monthly.selectedPeriod.periodKey, "2026-02");
    assert.equal(monthlyFeb.json.monthly.analytics.recordCount, 2);
    assert.equal(monthlyFeb.json.monthly.analytics.totalStreams, 400);
    assert.equal(
      monthlyFeb.json.monthly.analytics.totalRoyaltyScaled,
      (40n * 10n ** 12n).toString()
    );
    assert.equal(monthlyFeb.json.monthly.comparison.previousPeriodKey, "2026-01");
    assert.equal(monthlyFeb.json.monthly.comparison.royaltyChangePct, 100);
    assert.equal(monthlyFeb.json.monthly.comparison.streamsChangePct, 100);
    assert.equal(monthlyFeb.json.monthly.trend.length, 3);

    // Verify user1 Yearly Report for 2026 (Jan + Feb 2026 = 60 royalty, 600 streams vs 2025: 10 royalty, 100 streams)
    const yearly2026 = await apiReq(
      "/api/royalty/period-analytics?mode=yearly&year=2026",
      { cookie: user1Cookie }
    );
    assert.equal(yearly2026.status, 200);
    assert.equal(yearly2026.json.yearly.selectedYear, "2026");
    assert.equal(yearly2026.json.yearly.analytics.recordCount, 3);
    assert.equal(yearly2026.json.yearly.analytics.totalStreams, 600);
    assert.equal(
      yearly2026.json.yearly.analytics.totalRoyaltyScaled,
      (60n * 10n ** 12n).toString()
    );
    assert.equal(yearly2026.json.yearly.comparison.previousYear, "2025");
    assert.equal(yearly2026.json.yearly.comparison.royaltyChangePct, 500);
    assert.equal(yearly2026.json.yearly.calendarMonths.length, 12);
    assert.equal(yearly2026.json.yearly.calendarMonths[0].streams, 200); // Jan
    assert.equal(yearly2026.json.yearly.calendarMonths[1].streams, 400); // Feb
    assert.equal(yearly2026.json.yearly.calendarMonths[5].streams, 0); // Jun

    // Verify cross-user isolation on period-analytics & monthly/yearly CSV exports
    assert.equal(
      (
        await apiReq("/api/royalty/period-analytics?userId=True%20Knock%20Digital", {
          cookie: user1Cookie,
        })
      ).status,
      403
    );

    const febCsv = await apiReq("/api/royalty/export/csv?royaltyMonth=2026-02", {
      cookie: user1Cookie,
    });
    assert.equal(febCsv.status, 200);
    assert.equal(parseCsvText(febCsv.text).length, 3); // Header + 2 HR Music rows

    const yr2026Csv = await apiReq("/api/royalty/export/csv?royaltyYear=2026", {
      cookie: user1Cookie,
    });
    assert.equal(yr2026Csv.status, 200);
    assert.equal(parseCsvText(yr2026Csv.text).length, 4); // Header + 3 HR Music rows

    // Verify album filter + sortKey=recent
    const albumFiltered = await apiReq(
      "/api/royalty/transactions?album=Second%20Album&sortKey=recent",
      { cookie: user1Cookie }
    );
    assert.equal(albumFiltered.status, 200);
    assert.equal(albumFiltered.json.totalRows, 3);
    assert.equal(albumFiltered.json.rows[0].royaltyMonth, "2026-02");
  } finally {
    await new Promise((resolve) => srv.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("platform analytics handle empty demo DSP columns honestly and populate scoped metrics, charts, filters, and exports when DSP data exists", async () => {
  const tmpDir = fs.mkdtempSync(path.join(ROOT, ".tmp-platforms-"));
  const srv = createStandaloneServer({
    storeFilePath: path.join(tmpDir, "platforms-store.json"),
    csvFixturePath: REF_CSV_PATH,
  });
  await new Promise((resolve) => srv.listen(0, "127.0.0.1", resolve));
  const { port } = srv.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  async function apiReq(reqPath, { method = "GET", cookie = "", body } = {}) {
    const res = await fetch(`${baseUrl}${reqPath}`, {
      method,
      headers: {
        ...(cookie ? { Cookie: cookie } : {}),
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const setCookie = res.headers.get("set-cookie");
    const nextCookie = setCookie ? setCookie.split(";")[0] : cookie;
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return {
      status: res.status,
      json,
      text,
      cookie: nextCookie,
      contentDisposition: res.headers.get("content-disposition") || "",
    };
  }

  try {
    const adminLogin = await apiReq("/api/auth/login", {
      method: "POST",
      body: { identifier: "admin@tkd.dev", password: "AdminDemo#2026" },
    });
    const adminCookie = adminLogin.cookie;

    const user1Login = await apiReq("/api/auth/login", {
      method: "POST",
      body: { identifier: "user1@tkd.dev", password: "UserDemo#2026" },
    });
    const user1Cookie = user1Login.cookie;

    // 1. Demo CSV has empty DSP (Platform) and DSP ID -> zero invented platforms
    const demoSummary = await apiReq("/api/royalty/summary", { cookie: user1Cookie });
    assert.equal(demoSummary.status, 200);
    assert.equal(demoSummary.json.analytics.hasPlatformData, false);
    assert.deepEqual(demoSummary.json.analytics.byDsp, []);
    assert.deepEqual(demoSummary.json.filterOptions.platforms, []);

    // 2. Import dataset with populated DSP (Platform) and DSP ID values across two users
    const dspCsv = [
      METADATA_HEADERS.join(","),
      "IN,HR Music,True Knock Industries Pvt. Ltd.,HR Music,A,8910000000001,INHR00001,Track One,HR Singer,Comp,Debut Album,Prod,500,50.00,,,,,2026-02,Spotify,DSP001",
      "US,HR Music,True Knock Industries Pvt. Ltd.,HR Music,P,8910000000002,INHR00002,Track Two,HR Singer,Comp,Debut Album,Prod,300,30.00,,,,,2026-02,Spotify,DSP001",
      "IN,HR Music,True Knock Industries Pvt. Ltd.,HR Music,A,8910000000001,INHR00001,Track One,HR Singer,Comp,Debut Album,Prod,150,20.00,,,,,2026-02,Apple Music,DSP002",
      "US,HR Music,True Knock Industries Pvt. Ltd.,HR Music,A,8910000000001,INHR00001,Track One,HR Singer,Comp,Debut Album,Prod,100,15.00,,,,,2026-02,Apple Music,DSP003",
      "GB,HR Music,True Knock Industries Pvt. Ltd.,HR Music,P,8910000000003,INHR00003,Track Three,HR Singer,Comp,Second Album,Prod,50,5.00,,,,,2026-02,Apple Music,DSP002",
      // Different user (True Knock Digital) platform must never leak into user1 analytics or exports
      "US,TKD Label,TKD Co,True Knock Digital,A,8910000000999,INTKD99999,Other Song,Other Artist,Comp,Other Album,Prod,9999,999.00,,,,,2026-02,YouTube Music,DSP999",
    ].join("\n");

    const impRes = await apiReq("/api/admin/dataset/import", {
      method: "POST",
      cookie: adminCookie,
      body: {
        fileName: "multi-platform.csv",
        csvText: dspCsv,
        importMode: "replace",
        dataClassification: "demo",
      },
    });
    assert.equal(impRes.status, 200);
    assert.equal(impRes.json.totalRecords, 6);

    // 3. Verify scoped platform analytics + hydrated BigInt topSongs metrics for user1
    const userSummaryRes = await apiReq("/api/royalty/summary", { cookie: user1Cookie });
    assert.equal(userSummaryRes.status, 200);
    assert.deepEqual(userSummaryRes.json.filterOptions.platforms, [
      "Apple Music",
      "Spotify",
    ]);

    const analytics = hydrateAnalytics(userSummaryRes.json.analytics);
    assert.equal(analytics.hasPlatformData, true);
    assert.equal(analytics.byDsp.length, 2);

    const spotify = analytics.byDsp[0];
    assert.equal(spotify.platform, "Spotify");
    assert.equal(spotify.streams, 800);
    assert.equal(spotify.royaltyScaled, 80n * 10n ** 12n);
    assert.equal(spotify.uniqueTracks, 2);
    assert.equal(Math.round(spotify.sharePct * 100), 6666);
    assert.deepEqual(spotify.dspIds, ["DSP001"]);
    assert.equal(spotify.topSongs.length, 2);
    assert.equal(spotify.topSongs[0].song, "Track One");
    assert.equal(typeof spotify.topSongs[0].royaltyScaled, "bigint");
    assert.equal(spotify.topSongs[0].royaltyScaled, 50n * 10n ** 12n);

    const apple = analytics.byDsp[1];
    assert.equal(apple.platform, "Apple Music");
    assert.equal(apple.streams, 300);
    assert.equal(apple.royaltyScaled, 40n * 10n ** 12n);
    assert.equal(apple.uniqueTracks, 2);
    assert.equal(apple.uniqueCountries, 3);
    assert.deepEqual(apple.dspIds, ["DSP002", "DSP003"]);
    assert.equal(apple.topSongs[0].song, "Track One");
    assert.equal(apple.topSongs[0].streams, 250);
    assert.equal(apple.topSongs[0].royaltyScaled, 35n * 10n ** 12n);

    // 4. Verify platform filter on analytics + sorted transactions + q search on DSP ID
    const spotifyFiltered = await apiReq(
      "/api/royalty/summary?dspPlatform=Spotify",
      { cookie: user1Cookie }
    );
    assert.equal(spotifyFiltered.status, 200);
    assert.equal(spotifyFiltered.json.analytics.recordCount, 2);
    assert.equal(spotifyFiltered.json.analytics.totalStreams, 800);

    const appleTx = await apiReq(
      "/api/royalty/transactions?dspPlatform=Apple%20Music&sortKey=stream",
      { cookie: user1Cookie }
    );
    assert.equal(appleTx.status, 200);
    assert.equal(appleTx.json.totalRows, 3);
    assert.equal(appleTx.json.rows[0].stream, 150);
    assert.equal(appleTx.json.rows[2].stream, 50);

    const dspIdSearch = await apiReq(
      "/api/royalty/transactions?q=DSP003",
      { cookie: user1Cookie }
    );
    assert.equal(dspIdSearch.status, 200);
    assert.equal(dspIdSearch.json.totalRows, 1);
    assert.equal(dspIdSearch.json.rows[0].dspId, "DSP003");

    // 5. Verify cross-user isolation
    const foreignPlatform = await apiReq(
      "/api/royalty/summary?dspPlatform=YouTube%20Music",
      { cookie: user1Cookie }
    );
    assert.equal(foreignPlatform.status, 200);
    assert.equal(foreignPlatform.json.analytics.recordCount, 0);

    const crossUserAttempt = await apiReq(
      "/api/royalty/summary?userId=True%20Knock%20Digital",
      { cookie: user1Cookie }
    );
    assert.equal(crossUserAttempt.status, 403);

    // 6. Verify platform CSV export + Excel workbook "Platform Breakdown" sheet
    const spotifyCsvRes = await apiReq(
      "/api/royalty/export/csv?dspPlatform=Spotify",
      { cookie: user1Cookie }
    );
    assert.equal(spotifyCsvRes.status, 200);
    assert.match(spotifyCsvRes.contentDisposition, /Platform_Report_Spotify\.csv/);
    assert.equal(parseCsvText(spotifyCsvRes.text).length, 3);

    const allUserTx = await apiReq("/api/royalty/transactions?pageSize=250", {
      cookie: user1Cookie,
    });
    const hydratedRows = allUserTx.json.rows.map((r) => ({
      ...r,
      royaltyScaled: BigInt(r.royaltyScaled ?? 0),
    }));
    const xlsxOut = path.join(tmpDir, "platform-report.xlsx");
    exportWorkbookXlsx({
      rows: hydratedRows,
      analytics,
      filters: {},
      datasetInfo: { name: "multi-platform.csv" },
      fileName: xlsxOut,
    });
    const wb = XLSX.readFile(xlsxOut);
    assert.ok(wb.SheetNames.includes("Platform Breakdown"));
    const platformSheetRows = XLSX.utils.sheet_to_json(wb.Sheets["Platform Breakdown"]);
    assert.deepEqual(
      platformSheetRows.map((r) => r.Platform),
      ["Spotify", "Apple Music"]
    );
  } finally {
    await new Promise((resolve) => srv.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("verifies 3-year (2024-2026) and full 12-month (2026-01..2026-12) Monthly and Yearly analytics calculations accurately", async () => {
  const tmpDir = fs.mkdtempSync(path.join(ROOT, ".tmp-3yr-12mo-"));
  const srv = createStandaloneServer({
    storeFilePath: path.join(tmpDir, "3yr-store.json"),
    csvFixturePath: REF_CSV_PATH,
  });
  await new Promise((resolve) => srv.listen(0, "127.0.0.1", resolve));
  const { port } = srv.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  async function apiReq(reqPath, { method = "GET", cookie = "", body } = {}) {
    const res = await fetch(`${baseUrl}${reqPath}`, {
      method,
      headers: {
        ...(cookie ? { Cookie: cookie } : {}),
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const setCookie = res.headers.get("set-cookie");
    const nextCookie = setCookie ? setCookie.split(";")[0] : cookie;
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { status: res.status, json, text, cookie: nextCookie };
  }

  // Build exact 90-row 3-year CSV (2024: 6mo, 2025: 8mo, 2026: all 12mo, plus foreign user rows)
  const countries = ["IN", "US", "GB", "AE", "CA"];
  const tracks = [
    { upc: "8910000000101", isrc: "INHR24001", song: "Monsoon Echo", artist: "Aarav Rao", album: "Monsoon Tales", pt: "A", dsp: "Spotify", dspId: "DSP-SPOT-01" },
    { upc: "8910000000102", isrc: "INHR24002", song: "Midnight Drive", artist: "Meera Sen", album: "Night Signals", pt: "P", dsp: "Apple Music", dspId: "DSP-APPL-01" },
    { upc: "8910000000103", isrc: "INHR25003", song: "Skyline Dreams", artist: "Aarav Rao", album: "Horizons", pt: "DUO", dsp: "YouTube Music", dspId: "DSP-YT-01" },
    { upc: "8910000000104", isrc: "INHR26004", song: "Ocean Pulse", artist: "Kabir Verma", album: "Deep Blue", pt: "FAM6", dsp: "Spotify", dspId: "DSP-SPOT-02" },
  ];
  const lines = [METADATA_HEADERS.join(",")];
  const expectedHrByYear = {
    "2024": { streams: 0, royaltyScaled: 0n, count: 0 },
    "2025": { streams: 0, royaltyScaled: 0n, count: 0 },
    "2026": { streams: 0, royaltyScaled: 0n, count: 0 },
  };
  const expectedHrByMonth = new Map();

  function addRow(country, track, stream, royalty, releaseDate, royaltyMonth, userId = "HR Music", label = "HR Music", user = "True Knock Industries Pvt. Ltd.") {
    lines.push([
      country, label, user, userId, track.pt, track.upc, track.isrc,
      track.song, track.artist, "TKD Composer", track.album, "TKD Producer",
      String(stream), royalty, "", "", "", releaseDate, royaltyMonth, track.dsp, track.dspId,
    ].join(","));
    if (userId === "HR Music") {
      const yr = royaltyMonth.slice(0, 4);
      const rScaled = parseDecimalToScaled(royalty).scaled;
      expectedHrByYear[yr].streams += stream;
      expectedHrByYear[yr].royaltyScaled += rScaled;
      expectedHrByYear[yr].count += 1;
      const prevMo = expectedHrByMonth.get(royaltyMonth) || { streams: 0, royaltyScaled: 0n, count: 0 };
      prevMo.streams += stream;
      prevMo.royaltyScaled += rScaled;
      prevMo.count += 1;
      expectedHrByMonth.set(royaltyMonth, prevMo);
    }
  }

  ["2024-02", "2024-04", "2024-06", "2024-08", "2024-10", "2024-12"].forEach((mo, idx) => {
    addRow(countries[idx % 3], tracks[0], 100 + idx * 20, `${(10 + idx * 2).toFixed(2)}`, "2024-01-15", mo);
    addRow(countries[(idx + 1) % 3], tracks[1], 50 + idx * 10, `${(5.5 + idx).toFixed(2)}`, "2024-01-15", mo);
    addRow("DE", tracks[0], 5000, "999.00", "2024-01-15", mo, "True Knock Digital", "TKD Label", "TKD Co");
  });

  ["2025-01", "2025-03", "2025-05", "2025-07", "2025-08", "2025-10", "2025-11", "2025-12"].forEach((mo, idx) => {
    addRow(countries[idx % 4], tracks[1], 180 + idx * 25, `${(18.25 + idx * 2.5).toFixed(4)}`, "2025-01-10", mo);
    addRow(countries[(idx + 2) % 4], tracks[2], 120 + idx * 15, `${(12.125 + idx * 1.25).toFixed(4)}`, "2025-02-01", mo);
    addRow("DE", tracks[2], 6000, "888.00", "2025-02-01", mo, "True Knock Digital", "TKD Label", "TKD Co");
  });

  for (let m = 1; m <= 12; m++) {
    const mo = `2026-${String(m).padStart(2, "0")}`;
    const mult = m === 6 || m === 12 ? 2 : 1;
    addRow("IN", tracks[3], (200 + m * 30) * mult, `${((25.1234 + m * 3.1) * mult).toFixed(4)}`, "2026-01-01", mo);
    addRow("US", tracks[2], (150 + m * 20) * mult, `${((19.5 + m * 2.25) * mult).toFixed(4)}`, "2025-06-15", mo);
    addRow(countries[(m + 1) % 5], tracks[0], 90 + m * 10, `${(9.05 + m * 0.75).toFixed(4)}`, "2024-01-15", mo);
    addRow("FR", tracks[3], 9000, "777.00", "2026-01-01", mo, "True Knock Digital", "TKD Label", "TKD Co");
  }

  try {
    const adminLogin = await apiReq("/api/auth/login", {
      method: "POST",
      body: { identifier: "admin@tkd.dev", password: "AdminDemo#2026" },
    });
    const adminCookie = adminLogin.cookie;
    const user1Login = await apiReq("/api/auth/login", {
      method: "POST",
      body: { identifier: "user1@tkd.dev", password: "UserDemo#2026" },
    });
    const user1Cookie = user1Login.cookie;

    const impRes = await apiReq("/api/admin/dataset/import", {
      method: "POST",
      cookie: adminCookie,
      body: {
        fileName: "tkd_3yr_12mo_test.csv",
        csvText: lines.join("\n"),
        importMode: "replace",
        dataClassification: "demo",
      },
    });
    assert.equal(impRes.status, 200);
    assert.equal(impRes.json.totalRecords, 90);

    // 1. Overview & global user scoping check (64 HR Music rows only)
    const userSummary = await apiReq("/api/royalty/summary", { cookie: user1Cookie });
    assert.equal(userSummary.status, 200);
    assert.equal(userSummary.json.authorizedCount, 64);
    assert.equal(userSummary.json.analytics.currentReportingPeriod, "December 2026");

    // 2. Verify all 3 years (2024, 2025, 2026) and Yearly comparisons
    const y2024Res = await apiReq("/api/royalty/period-analytics?mode=yearly&year=2024", { cookie: user1Cookie });
    assert.equal(y2024Res.status, 200);
    assert.deepEqual(y2024Res.json.availableYears, ["2024", "2025", "2026"]);
    assert.equal(y2024Res.json.availableMonths.length, 26);
    assert.equal(y2024Res.json.yearly.comparison, null);
    assert.equal(y2024Res.json.yearly.analytics.recordCount, expectedHrByYear["2024"].count);
    assert.equal(y2024Res.json.yearly.analytics.totalStreams, expectedHrByYear["2024"].streams);
    assert.equal(
      y2024Res.json.yearly.analytics.totalRoyaltyScaled,
      expectedHrByYear["2024"].royaltyScaled.toString()
    );
    assert.equal(y2024Res.json.yearly.calendarMonths[0].count, 0); // Jan 2024 empty
    assert.equal(y2024Res.json.yearly.calendarMonths[1].count, 2); // Feb 2024 populated

    const y2025Res = await apiReq("/api/royalty/period-analytics?mode=yearly&year=2025", { cookie: user1Cookie });
    assert.equal(y2025Res.status, 200);
    assert.equal(y2025Res.json.yearly.comparison.previousYear, "2024");
    assert.equal(y2025Res.json.yearly.analytics.totalStreams, expectedHrByYear["2025"].streams);
    assert.equal(
      y2025Res.json.yearly.comparison.royaltyDiffScaled,
      (expectedHrByYear["2025"].royaltyScaled - expectedHrByYear["2024"].royaltyScaled).toString()
    );

    const y2026Res = await apiReq("/api/royalty/period-analytics?mode=yearly&year=2026", { cookie: user1Cookie });
    assert.equal(y2026Res.status, 200);
    assert.equal(y2026Res.json.yearly.selectedYear, "2026");
    assert.equal(y2026Res.json.yearly.comparison.previousYear, "2025");
    assert.equal(y2026Res.json.yearly.analytics.recordCount, 36);
    assert.equal(y2026Res.json.yearly.analytics.totalStreams, expectedHrByYear["2026"].streams);
    assert.equal(
      y2026Res.json.yearly.analytics.totalRoyaltyScaled,
      expectedHrByYear["2026"].royaltyScaled.toString()
    );
    // All 12 calendar months of 2026 populated
    assert.equal(y2026Res.json.yearly.calendarMonths.length, 12);
    for (let idx = 0; idx < 12; idx++) {
      const moKey = `2026-${String(idx + 1).padStart(2, "0")}`;
      const cal = y2026Res.json.yearly.calendarMonths[idx];
      assert.equal(cal.periodKey, moKey);
      assert.equal(cal.count, 3);
      assert.equal(cal.streams, expectedHrByMonth.get(moKey).streams);
      assert.equal(cal.royaltyScaled, expectedHrByMonth.get(moKey).royaltyScaled.toString());
    }

    // 3. Verify cross-year Monthly comparison (Jan 2026 compares vs Dec 2025 even when filtered to year 2026)
    const jan2026Res = await apiReq(
      "/api/royalty/period-analytics?mode=monthly&monthYear=2026&period=2026-01",
      { cookie: user1Cookie }
    );
    assert.equal(jan2026Res.status, 200);
    assert.equal(jan2026Res.json.monthly.trend.length, 12);
    assert.equal(jan2026Res.json.monthly.comparison.previousPeriodKey, "2025-12");
    assert.equal(jan2026Res.json.monthly.comparison.previousLabel, "December 2025");
    assert.equal(
      jan2026Res.json.monthly.analytics.totalRoyaltyScaled,
      expectedHrByMonth.get("2026-01").royaltyScaled.toString()
    );

    // 4. Verify ALL 12 months in 2026 individually return accurate totals & MoM deltas
    for (let m = 1; m <= 12; m++) {
      const moKey = `2026-${String(m).padStart(2, "0")}`;
      const prevKey = m === 1 ? "2025-12" : `2026-${String(m - 1).padStart(2, "0")}`;
      const mRes = await apiReq(
        `/api/royalty/period-analytics?mode=monthly&monthYear=ALL&period=${moKey}`,
        { cookie: user1Cookie }
      );
      assert.equal(mRes.status, 200);
      assert.equal(mRes.json.monthly.trend.length, 26);
      assert.equal(mRes.json.monthly.selectedPeriod.periodKey, moKey);
      assert.equal(mRes.json.monthly.analytics.totalStreams, expectedHrByMonth.get(moKey).streams);
      assert.equal(
        mRes.json.monthly.analytics.totalRoyaltyScaled,
        expectedHrByMonth.get(moKey).royaltyScaled.toString()
      );
      assert.equal(mRes.json.monthly.comparison.previousPeriodKey, prevKey);
    }

    // 5. Verify Monthly & Yearly CSV exports exclude foreign user rows cleanly
    const m06Csv = await apiReq("/api/royalty/export/csv?royaltyMonth=2026-06", { cookie: user1Cookie });
    assert.equal(m06Csv.status, 200);
    assert.equal(parseCsvText(m06Csv.text).length, 4); // Header + 3 HR Music rows
    const y2026Csv = await apiReq("/api/royalty/export/csv?royaltyYear=2026", { cookie: user1Cookie });
    assert.equal(y2026Csv.status, 200);
    assert.equal(parseCsvText(y2026Csv.text).length, 37); // Header + 36 HR Music rows
  } finally {
    await new Promise((resolve) => srv.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("enforces User-wise (not Label-wise) isolation, cascading Country->Month->Year and Platform->Country->Month->Year filters, and 3-source separation on TKD_Synthetic_Test_Metadata.csv", async () => {
  const synthCsvPath = path.join(ROOT, "public", "TKD_Synthetic_Test_Metadata.csv");
  assert.ok(fs.existsSync(synthCsvPath), "TKD_Synthetic_Test_Metadata.csv must exist in public/");
  const synthCsvText = fs.readFileSync(synthCsvPath, "utf8");
  const parsedFile = await parseAndValidateFile(
    makeFileMock("TKD_Synthetic_Test_Metadata.csv", synthCsvText),
    [],
    "replace"
  );
  assert.equal(parsedFile.totalRecords, 2520);
  assert.equal(parsedFile.validCount, 2520);
  assert.equal(parsedFile.invalidCount, 0);
  assert.equal(parsedFile.duplicateCount, 0);

  const synthRows = parsedFile.validRecords;
  const synth1Expected = synthRows.filter((r) => r.userId === "SYN-USR-101");
  assert.equal(synth1Expected.length, 504);

  const tmpDir = fs.mkdtempSync(path.join(ROOT, ".tmp-synth-"));
  const srv = createStandaloneServer({
    storeFilePath: path.join(tmpDir, "synth-store.json"),
    csvFixturePath: REF_CSV_PATH,
  });
  await new Promise((resolve) => srv.listen(0, "127.0.0.1", resolve));
  const { port } = srv.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  async function apiReq(reqPath, { method = "GET", cookie = "", body } = {}) {
    const res = await fetch(`${baseUrl}${reqPath}`, {
      method,
      headers: {
        ...(cookie ? { Cookie: cookie } : {}),
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const setCookie = res.headers.get("set-cookie");
    const nextCookie = setCookie ? setCookie.split(";")[0] : cookie;
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { status: res.status, json, text, cookie: nextCookie };
  }

  try {
    const adminLogin = await apiReq("/api/auth/login", {
      method: "POST",
      body: { identifier: "admin@tkd.dev", password: "AdminDemo#2026" },
    });
    const adminCookie = adminLogin.cookie;

    // 1. Switch to Synthetic Test CSV via /api/admin/dataset/switch-source
    const switchSynth = await apiReq("/api/admin/dataset/switch-source", {
      method: "POST",
      cookie: adminCookie,
      body: { source: "synthetic" },
    });
    assert.equal(switchSynth.status, 200);
    assert.equal(switchSynth.json.totalRecords, 2520);
    assert.equal(switchSynth.json.datasetMeta.dataClassification, "synthetic");
    assert.equal(switchSynth.json.datasetMeta.sourceType, "synthetic-test");

    // 2. Verify all 5 synthetic users exist in session devAccounts when synthetic dataset is active
    const sessRes = await apiReq("/api/auth/session");
    assert.equal(sessRes.status, 200);
    assert.equal(sessRes.json.devSessionEnabled, true);
    const synthEmails = sessRes.json.devAccounts
      .filter((a) => a.isSyntheticTestAccount)
      .map((a) => a.email)
      .sort();
    assert.deepEqual(synthEmails, [
      "synth1@tkd.test",
      "synth2@tkd.test",
      "synth3@tkd.test",
      "synth4@tkd.test",
      "synth5@tkd.test",
    ]);

    // 3. Sign in as synth1@tkd.test (SYN-USR-101) & synth2@tkd.test (SYN-USR-102)
    const s1Cookie = (
      await apiReq("/api/auth/login", {
        method: "POST",
        body: { identifier: "synth1@tkd.test", password: "UserDemo#2026" },
      })
    ).cookie;
    const s2Cookie = (
      await apiReq("/api/auth/login", {
        method: "POST",
        body: { identifier: "synth2@tkd.test", password: "UserDemo#2026" },
      })
    ).cookie;

    // Verify User-wise != Label-wise: both synth1 and synth2 have records under "SYN Label Horizon",
    // yet querying synth1 scoped by label="SYN Label Horizon" MUST ONLY return SYN-USR-101 rows
    const expectedS1Horizon = synth1Expected.filter((r) => r.label === "SYN Label Horizon");
    const s1HorizonRes = await apiReq(
      "/api/royalty/summary?label=SYN%20Label%20Horizon",
      { cookie: s1Cookie }
    );
    assert.equal(s1HorizonRes.status, 200);
    assert.equal(s1HorizonRes.json.matchedCount, expectedS1Horizon.length);
    assert.deepEqual(s1HorizonRes.json.filterOptions.userIds, ["SYN-USR-101"]);

    // Verify cross-user rejection
    assert.equal(
      (await apiReq("/api/royalty/summary?userId=SYN-USR-102", { cookie: s1Cookie })).status,
      403
    );
    assert.equal(
      (await apiReq("/api/royalty/summary?userId=SYN-USR-101", { cookie: s2Cookie })).status,
      403
    );

    // Verify exact total streams and royalty against independent CSV math for SYN-USR-101
    const s1AnalyticsExpected = computeAnalytics(synth1Expected);
    const s1FullRes = await apiReq("/api/royalty/summary", { cookie: s1Cookie });
    assert.equal(s1FullRes.status, 200);
    assert.equal(s1FullRes.json.authorizedCount, 504);
    assert.equal(s1FullRes.json.analytics.totalStreams, s1AnalyticsExpected.totalStreams);
    assert.equal(
      s1FullRes.json.analytics.totalRoyaltyScaled,
      s1AnalyticsExpected.totalRoyaltyScaled.toString()
    );
    assert.equal(s1FullRes.json.filterOptions.countries.length, 10);
    assert.equal(s1FullRes.json.filterOptions.platforms.length, 7);
    assert.deepEqual(s1FullRes.json.filterOptions.years, ["2024", "2025", "2026"]);

    // 4. Verify Country -> Month -> Year cascading options & exact totals
    // JP is active only in 2026 months Mar-Dec (monthNums 3..12, year 2026)
    const jpCascaded = await apiReq("/api/royalty/summary?country=JP", { cookie: s1Cookie });
    assert.equal(jpCascaded.status, 200);
    assert.deepEqual(jpCascaded.json.scopedOptions.countryYears, ["2026"]);
    assert.deepEqual(
      jpCascaded.json.scopedOptions.countryMonths.map((m) => m.monthNum),
      [3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
    );

    const expectedInJun2026 = synth1Expected.filter(
      (r) => r.country === "IN" && r.royaltyMonth === "2026-06"
    );
    const inJun2026Res = await apiReq(
      "/api/royalty/summary?country=IN&monthNum=6&royaltyYear=2026",
      { cookie: s1Cookie }
    );
    assert.equal(inJun2026Res.status, 200);
    assert.equal(inJun2026Res.json.matchedCount, expectedInJun2026.length);
    const inJun2026ExpectedAnalytics = computeAnalytics(expectedInJun2026);
    assert.equal(inJun2026Res.json.analytics.totalStreams, inJun2026ExpectedAnalytics.totalStreams);
    assert.equal(
      inJun2026Res.json.analytics.totalRoyaltyScaled,
      inJun2026ExpectedAnalytics.totalRoyaltyScaled.toString()
    );

    // 5. Verify Platform -> Country -> Month -> Year cascading options & exact totals
    // Wynk Music is active only in 2025-2026
    const wynkCascaded = await apiReq("/api/royalty/summary?dspPlatform=Wynk%20Music", {
      cookie: s1Cookie,
    });
    assert.equal(wynkCascaded.status, 200);
    assert.deepEqual(wynkCascaded.json.scopedOptions.platformYears, ["2025", "2026"]);

    const expectedSpotUsDec2026 = synth1Expected.filter(
      (r) =>
        r.dspPlatform === "Spotify" &&
        r.country === "US" &&
        r.royaltyMonth === "2026-12"
    );
    const spotUsDec2026Res = await apiReq(
      "/api/royalty/summary?dspPlatform=Spotify&country=US&monthNum=12&royaltyYear=2026",
      { cookie: s1Cookie }
    );
    assert.equal(spotUsDec2026Res.status, 200);
    assert.equal(spotUsDec2026Res.json.matchedCount, expectedSpotUsDec2026.length);
    const spotUsDecAnalytics = computeAnalytics(expectedSpotUsDec2026);
    assert.equal(
      spotUsDec2026Res.json.analytics.totalRoyaltyScaled,
      spotUsDecAnalytics.totalRoyaltyScaled.toString()
    );

    // 6. Verify Yearly & Monthly reports include 12 calendar months, YoY & MoM comparisons, and platform breakdowns
    const yearly2026 = await apiReq("/api/royalty/period-analytics?mode=yearly&year=2026", {
      cookie: s1Cookie,
    });
    assert.equal(yearly2026.status, 200);
    assert.equal(yearly2026.json.yearly.calendarMonths.length, 12);
    assert.ok(yearly2026.json.yearly.calendarMonths.every((m) => m.streams > 0));
    assert.equal(yearly2026.json.yearly.comparison.previousYear, "2025");
    assert.equal(yearly2026.json.yearly.analytics.byDsp.length, 7);
    assert.equal(yearly2026.json.yearly.analytics.byCountry.length, 10);

    // 7. Verify production dataset protection (switch-source blocked with 409 when production active without explicit confirm)
    const prodCsv = [
      METADATA_HEADERS.join(","),
      "IN,Real Label,Real User Co,REAL-USR-01,A,8900000000001,INREAL001,Real Song,Real Artist,Comp,Real Album,Prod,100,10.00,Hindi,Pop,Up,2026-01-01,2026-01,Spotify,DSP-REAL-1",
    ].join("\n");
    const prodImport = await apiReq("/api/admin/dataset/import", {
      method: "POST",
      cookie: adminCookie,
      body: {
        fileName: "prod-release.csv",
        csvText: prodCsv,
        importMode: "replace",
        dataClassification: "production",
      },
    });
    assert.equal(prodImport.status, 200);

    // Quick dev accounts must disable automatically in production mode
    const prodSess = await apiReq("/api/auth/session");
    assert.equal(prodSess.json.devSessionEnabled, false);
    assert.equal(prodSess.json.devAccounts.length, 0);

    // Switching silently to synthetic while production is active MUST fail with 409
    const blockedSwitch = await apiReq("/api/admin/dataset/switch-source", {
      method: "POST",
      cookie: adminCookie,
      body: { source: "synthetic" },
    });
    assert.equal(blockedSwitch.status, 409);

    // Restoring original Demo CSV works cleanly with explicit confirmation
    const explicitRestore = await apiReq("/api/admin/dataset/switch-source", {
      method: "POST",
      cookie: adminCookie,
      body: { source: "demo", confirmReplaceProduction: true },
    });
    assert.equal(explicitRestore.status, 200);
    assert.equal(explicitRestore.json.totalRecords, 8460);
    assert.equal(explicitRestore.json.datasetMeta.dataClassification, "demo");
  } finally {
    await new Promise((resolve) => srv.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("displays multiple artists in the same label and multi-artist rows comma-separated without merging names together", async () => {
  // 1. Unit verification on single/multi/double-space separator patterns from Metadata-Format.csv
  assert.equal(formatCommaSeparatedNames("Chang Vish  Mihika"), "Chang Vish, Mihika");
  assert.equal(
    formatCommaSeparatedNames("Mahendra Kapoor  Sapna Awasthi  Chorus  Vishaldeep"),
    "Mahendra Kapoor, Sapna Awasthi, Chorus, Vishaldeep"
  );
  assert.equal(formatCommaSeparatedNames("Aarav Mehta,Diya Kapoor"), "Aarav Mehta, Diya Kapoor");
  assert.equal(formatCommaSeparatedNames("S. P. Balasubrahmanyam"), "S. P. Balasubrahmanyam");
  assert.deepEqual(splitMultiNames("Eric Stephen  Rohit  Maan"), [
    "Eric Stephen",
    "Rohit",
    "Maan",
  ]);

  // 2. Demo CSV (Metadata-Format.csv): label "3300 Records" has multiple distinct artists ("God's Armour" + "Chang Vish  Mihika")
  const rawDemo = fs.readFileSync(REF_CSV_PATH, "utf8");
  const demoParsed = await parseAndValidateFile(
    makeFileMock("Metadata-Format.csv", rawDemo),
    [],
    "replace"
  );
  const demoAnalytics = computeAnalytics(demoParsed.validRecords);
  const label3300 = demoAnalytics.byLabel.find((l) => l.name === "3300 Records");
  assert.ok(label3300);
  assert.equal(label3300.uniqueArtists, 3);
  assert.equal(label3300.artists, "God's Armour, Chang Vish, Mihika");

  const dilKiBaatTrack = demoAnalytics.byTrack.find((t) => t.song === "Dil Ki Baat");
  assert.ok(dilKiBaatTrack);
  assert.equal(dilKiBaatTrack.artists, "Chang Vish, Mihika");

  // 3. Dedicated custom multi-artist CSV: one Label spanning solo + collaborative artists across multiple rows & songs
  const multiArtistCsv = [
    METADATA_HEADERS.join(","),
    "IN,Shared Horizon Label,Synth Co,SYN-USR-201,A,8910000000201,INMA001,Song One,Artist Alpha,Comp A,Shared Album,Prod A,100,10.00,Hindi,Pop,Up,2026-01-01,2026-06,Spotify,DSP-1",
    'IN,Shared Horizon Label,Synth Co,SYN-USR-201,P,8910000000202,INMA002,Song Two,"Artist Beta,Artist Gamma",Comp B,Shared Album,Prod B,200,20.00,Hindi,Pop,Up,2026-01-02,2026-06,Apple Music,DSP-2',
    "US,Shared Horizon Label,Synth Co,SYN-USR-201,A,8910000000203,INMA003,Song Three,Artist Delta  Artist Alpha,Comp C,Second Album,Prod C,300,30.00,English,Indie,Chill,2026-01-03,2026-06,YouTube Music,DSP-3",
  ].join("\n");

  const customParsed = await parseAndValidateFile(
    makeFileMock("multi-artist-label.csv", multiArtistCsv),
    [],
    "replace"
  );
  assert.equal(customParsed.validCount, 3);
  const customAnalytics = computeAnalytics(customParsed.validRecords);
  assert.equal(customAnalytics.byLabel.length, 1);
  assert.equal(customAnalytics.byLabel[0].name, "Shared Horizon Label");
  assert.equal(customAnalytics.byLabel[0].uniqueArtists, 4);
  assert.equal(
    customAnalytics.byLabel[0].artists,
    "Artist Alpha, Artist Beta, Artist Gamma, Artist Delta"
  );
  assert.equal(
    customAnalytics.byAlbum[0].artists,
    "Artist Alpha, Artist Beta, Artist Gamma"
  );
  const songTwo = customAnalytics.byTrack.find((t) => t.song === "Song Two");
  assert.equal(songTwo.artists, "Artist Beta, Artist Gamma");
  const songThree = customAnalytics.byTrack.find((t) => t.song === "Song Three");
  assert.equal(songThree.artists, "Artist Delta, Artist Alpha");

  // Filtering by an individual artist matches collaborative tracks cleanly
  assert.equal(
    filterTransactions(customParsed.validRecords, { artist: "Artist Gamma" }).length,
    1
  );
  assert.equal(
    filterTransactions(customParsed.validRecords, { artist: "Artist Alpha" }).length,
    2
  );
  assert.equal(
    filterTransactions(customParsed.validRecords, { q: "Artist Beta, Artist Gamma" }).length,
    1
  );

  // 4. Updated TKD_Synthetic_Test_Metadata.csv has comma-separated multi-artists under every Label
  const synthText = fs.readFileSync(
    path.join(ROOT, "public", "TKD_Synthetic_Test_Metadata.csv"),
    "utf8"
  );
  const synthParsed = await parseAndValidateFile(
    makeFileMock("TKD_Synthetic_Test_Metadata.csv", synthText),
    [],
    "replace"
  );
  const synthAnalytics = computeAnalytics(synthParsed.validRecords);
  for (const lbl of synthAnalytics.byLabel) {
    assert.ok(lbl.uniqueArtists >= 7, `${lbl.name} should have >= 7 unique artists`);
    assert.ok(lbl.artists.includes(", "), `${lbl.name} artists must be comma-separated`);
  }
});

test("Auto-loads Synthetic Test CSV (2,520 rows) by default on fresh boots and Vercel cold starts without manual switching", async () => {
  assert.ok(
    fs.existsSync(path.join(ROOT, "fixtures", "TKD_Synthetic_Test_Metadata.csv")),
    "fixtures/TKD_Synthetic_Test_Metadata.csv must exist for Vercel serverless includeFiles"
  );

  const tmpDir = fs.mkdtempSync(path.join(ROOT, ".tmp-default-synth-"));
  const prevVercel = process.env.VERCEL;
  const prevDefaultSource = process.env.DEFAULT_DATA_SOURCE;

  try {
    process.env.VERCEL = "1";
    delete process.env.DEFAULT_DATA_SOURCE;

    // 1. Fresh Vercel cold start with NO csvFixturePath automatically seeds TKD_Synthetic_Test_Metadata.csv
    const vercelHandler = createRoyaltyApiMiddleware({
      storeFilePath: path.join(tmpDir, "vercel-cold-store.json"),
    });

    function invokeMock({ url, method = "GET", headers = {}, body }) {
      return new Promise((resolve, reject) => {
        const chunks = [];
        const res = {
          statusCode: 200,
          headers: {},
          setHeader(k, v) {
            this.headers[k.toLowerCase()] = v;
          },
          end(data) {
            if (data) chunks.push(Buffer.isBuffer(data) ? data : Buffer.from(String(data)));
            const text = Buffer.concat(chunks).toString("utf8");
            let json = null;
            try {
              json = JSON.parse(text);
            } catch {
              json = null;
            }
            resolve({ status: this.statusCode, headers: this.headers, text, json });
          },
        };
        const req = {
          url,
          method,
          headers: { host: "royalty-theta.vercel.app", "x-forwarded-proto": "https", ...headers },
          body,
          on() {},
        };
        vercelHandler(req, res, (err) => (err ? reject(err) : resolve({ status: 404, text: "" })));
      });
    }

    const coldSession = await invokeMock({ url: "/api/auth/session" });
    assert.equal(coldSession.status, 200);
    assert.equal(coldSession.json.datasetMeta.fileName, "TKD_Synthetic_Test_Metadata.csv");
    assert.equal(coldSession.json.datasetMeta.sourceType, "synthetic-test");
    assert.equal(coldSession.json.datasetMeta.dataClassification, "synthetic");
    assert.equal(coldSession.json.datasetMeta.isSynthetic, true);
    assert.equal(coldSession.json.datasetMeta.summary.validCount, 2520);
    const devEmails = coldSession.json.devAccounts.map((a) => a.email);
    assert.ok(devEmails.includes("synth1@tkd.test"));
    assert.ok(devEmails.includes("synth5@tkd.test"));
    assert.ok(devEmails.includes("admin@tkd.dev"));

    // Log in immediately as synth1@tkd.test without ever calling switch-source
    const loginSynth = await invokeMock({
      url: "/api/auth/login",
      method: "POST",
      headers: { "content-type": "application/json" },
      body: { identifier: "synth1@tkd.test", password: "UserDemo#2026" },
    });
    assert.equal(loginSynth.status, 200);
    const synthCookie = String(loginSynth.headers["set-cookie"] || "").split(";")[0];
    assert.ok(synthCookie.startsWith("tkd_session="));

    const synthSummary = await invokeMock({
      url: "/api/royalty/summary",
      headers: { cookie: synthCookie },
    });
    assert.equal(synthSummary.status, 200);
    assert.equal(synthSummary.json.authorizedCount, 504);
    assert.equal(synthSummary.json.analytics.byDsp.length, 7);
    assert.equal(synthSummary.json.analytics.byCountry.length, 10);
    assert.equal(synthSummary.json.analytics.byRoyaltyMonth.length, 36);
    assert.deepEqual(synthSummary.json.filterOptions.years, ["2024", "2025", "2026"]);

    // 2. Explicit DEFAULT_DATA_SOURCE=demo preserves original 8,460-row Metadata-Format.csv startup option
    process.env.DEFAULT_DATA_SOURCE = "demo";
    const demoDefaultHandler = createRoyaltyApiMiddleware({
      storeFilePath: path.join(tmpDir, "demo-override-store.json"),
    });
    const demoSession = await new Promise((resolve, reject) => {
      const chunks = [];
      demoDefaultHandler(
        { url: "/api/auth/session", method: "GET", headers: { host: "localhost:5180" }, on() {} },
        {
          statusCode: 200,
          headers: {},
          setHeader(k, v) {
            this.headers[k.toLowerCase()] = v;
          },
          end(data) {
            if (data) chunks.push(Buffer.from(String(data)));
            resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
          },
        },
        reject
      );
    });
    assert.equal(demoSession.datasetMeta.fileName, "Metadata-Format.csv");
    assert.equal(demoSession.datasetMeta.summary.validCount, 8460);
    assert.equal(demoSession.datasetMeta.dataClassification, "demo");

    // 3. Removing DEFAULT_DATA_SOURCE upgrades that untouched system-seeded demo store once to Synthetic
    delete process.env.DEFAULT_DATA_SOURCE;
    const upgradedHandler = createRoyaltyApiMiddleware({
      storeFilePath: path.join(tmpDir, "demo-override-store.json"),
    });
    const upgradedSession = await new Promise((resolve, reject) => {
      const chunks = [];
      upgradedHandler(
        { url: "/api/auth/session", method: "GET", headers: { host: "localhost:5180" }, on() {} },
        {
          statusCode: 200,
          headers: {},
          setHeader(k, v) {
            this.headers[k.toLowerCase()] = v;
          },
          end(data) {
            if (data) chunks.push(Buffer.from(String(data)));
            resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
          },
        },
        reject
      );
    });
    assert.equal(upgradedSession.datasetMeta.fileName, "TKD_Synthetic_Test_Metadata.csv");
    assert.equal(upgradedSession.datasetMeta.summary.validCount, 2520);
    assert.equal(upgradedSession.datasetMeta.isSynthetic, true);
  } finally {
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
    if (prevDefaultSource === undefined) delete process.env.DEFAULT_DATA_SOURCE;
    else process.env.DEFAULT_DATA_SOURCE = prevDefaultSource;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Enforces GO/CLEAR draft filter separation, scoped cascadeIndex, and removes Country filters from general panels while preserving Countries page", async () => {
  const synthText = fs.readFileSync(
    path.join(ROOT, "public", "TKD_Synthetic_Test_Metadata.csv"),
    "utf8"
  );
  const parsed = await parseAndValidateFile(
    makeFileMock("TKD_Synthetic_Test_Metadata.csv", synthText),
    [],
    "replace"
  );

  // 1. General free-text search must NOT implicitly match Country names/codes unless includeCountryInSearch is true
  const s1Rows = parsed.validRecords.filter((r) => r.userId === "SYN-USR-101");
  const generalIndiaSearch = filterTransactions(s1Rows, { q: "India" });
  assert.equal(
    generalIndiaSearch.length,
    0,
    "General search q='India' must not match records solely by Country"
  );
  const countriesPageIndiaSearch = filterTransactions(s1Rows, {
    q: "India",
    includeCountryInSearch: true,
  });
  assert.equal(
    countriesPageIndiaSearch.length,
    s1Rows.filter((r) => r.country === "IN").length,
    "Countries page search with includeCountryInSearch=true must match country names"
  );

  // 2. Backend summary returns scoped cascadeIndex so Countries & Platforms can update dropdown options without premature data fetches
  const tmpDir = fs.mkdtempSync(path.join(ROOT, ".tmp-ux-"));
  try {
    const handler = createRoyaltyApiMiddleware({
      storeFilePath: path.join(tmpDir, "ux-store.json"),
    });
    function invoke({ url, method = "GET", headers = {}, body }) {
      return new Promise((resolve, reject) => {
        const chunks = [];
        const res = {
          statusCode: 200,
          headers: {},
          setHeader(k, v) {
            this.headers[k.toLowerCase()] = v;
          },
          end(data) {
            if (data) chunks.push(Buffer.isBuffer(data) ? data : Buffer.from(String(data)));
            const text = Buffer.concat(chunks).toString("utf8");
            let json = null;
            try {
              json = JSON.parse(text);
            } catch {
              json = null;
            }
            resolve({ status: this.statusCode, headers: this.headers, text, json });
          },
        };
        handler(
          { url, method, headers: { host: "localhost:5180", ...headers }, body, on() {} },
          res,
          reject
        );
      });
    }

    const loginS1 = await invoke({
      url: "/api/auth/login",
      method: "POST",
      headers: { "content-type": "application/json" },
      body: { identifier: "synth1@tkd.test", password: "UserDemo#2026" },
    });
    assert.equal(loginS1.status, 200);
    const s1Cookie = String(loginS1.headers["set-cookie"] || "").split(";")[0];

    const summaryRes = await invoke({
      url: "/api/royalty/summary",
      headers: { cookie: s1Cookie },
    });
    assert.equal(summaryRes.status, 200);
    assert.equal(summaryRes.json.authorizedCount, 504);
    const idx = summaryRes.json.scopedOptions?.cascadeIndex;
    assert.ok(idx?.byCountry?.JP, "cascadeIndex.byCountry.JP must exist");
    assert.deepEqual(
      idx.byCountry.JP.months.map((m) => m.monthNum),
      [3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
    );
    assert.deepEqual(idx.byCountry.JP.yearsByMonth.ALL, ["2026"]);
    assert.ok(idx?.byPlatform?.Spotify, "cascadeIndex.byPlatform.Spotify must exist");
    assert.deepEqual(idx.byPlatform.Spotify.yearsByMonth.ALL, ["2024", "2025", "2026"]);

    // Cross-user isolation remains enforced
    const forbidden = await invoke({
      url: "/api/royalty/summary?userId=SYN-USR-102",
      headers: { cookie: s1Cookie },
    });
    assert.equal(forbidden.status, 403);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // 3. Verify Country filter controls are absent from general panels and FilterActionButtons GO/CLEAR is integrated
  const filesWithoutCountryFilter = [
    path.join(ROOT, "src", "App.jsx"),
    path.join(ROOT, "src", "components", "user", "MyRoyaltiesPage.jsx"),
    path.join(ROOT, "src", "components", "user", "PlatformsPage.jsx"),
    path.join(ROOT, "src", "components", "user", "PeriodReportsPages.jsx"),
    path.join(ROOT, "src", "components", "TransactionTable.jsx"),
  ];
  for (const filePath of filesWithoutCountryFilter) {
    const src = fs.readFileSync(filePath, "utf8");
    assert.doesNotMatch(
      src,
      /Filter by Country|Select Country|Statement Country filter/,
      `${path.basename(filePath)} must not contain a Country filter control`
    );
    assert.match(
      src,
      /FilterActionButtons/,
      `${path.basename(filePath)} must use GO/CLEAR FilterActionButtons`
    );
  }

  const catalogSrc = fs.readFileSync(
    path.join(ROOT, "src", "components", "user", "CatalogCountriesDownloadsPages.jsx"),
    "utf8"
  );
  assert.doesNotMatch(catalogSrc, /Statement Country filter|stmtCountry/);
  assert.match(catalogSrc, /aria-label="1\. Select Country"/);
  assert.match(catalogSrc, /Platform-wise Breakdown/);
});
