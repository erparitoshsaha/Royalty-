import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseAndValidateFile } from "../src/utils/importer.js";
import { hydrateRecord, serializeRecord } from "../src/utils/analytics.js";
import { hashPassword } from "./auth.js";
import {
  createPostgresPersistence,
  getPostgresConnectionString,
} from "./dbPostgres.js";

const DEFAULT_DEMO_PASSWORDS = {
  admin: "AdminDemo#2026",
  user: "UserDemo#2026",
};

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolveCsvPath(customPath, defaultFileName = "Metadata-Format.csv") {
  const candidates = [
    customPath,
    path.resolve(__dirname, "..", "fixtures", defaultFileName),
    path.resolve(__dirname, "..", "public", defaultFileName),
    path.resolve(__dirname, "..", "dist", defaultFileName),
    path.resolve(__dirname, "..", defaultFileName),
    path.resolve(process.cwd(), "fixtures", defaultFileName),
    path.resolve(process.cwd(), "public", defaultFileName),
    path.resolve(process.cwd(), "dist", defaultFileName),
    path.resolve(process.cwd(), defaultFileName),
  ].filter(Boolean);

  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) return p;
    } catch {
      // ignore path access issues on restricted runtimes
    }
  }
  return null;
}

function getDefaultSessionSecret(isVercelEphemeral) {
  if (process.env.SESSION_SECRET) {
    return String(process.env.SESSION_SECRET).trim();
  }
  if (isVercelEphemeral) {
    // Deterministic fallback for stateless demo cookies across Vercel Lambda containers
    const seed =
      process.env.VERCEL_PROJECT_ID ||
      process.env.VERCEL_GIT_REPO_SLUG ||
      "tkd-royalty-vercel-demo";
    return crypto
      .createHash("sha256")
      .update(`tkd-demo-session-key:${seed}`)
      .digest("hex");
  }
  return crypto.randomBytes(32).toString("hex");
}

function createSyntheticUsers(now = new Date().toISOString()) {
  const syntheticSpecs = [
    {
      id: "usr-synth-101",
      email: "synth1@tkd.test",
      mobile: "+910000000101",
      displayName: "Synthetic User — Aarav Mehta",
      mappedUserIds: ["SYN-USR-101"],
    },
    {
      id: "usr-synth-102",
      email: "synth2@tkd.test",
      mobile: "+910000000102",
      displayName: "Synthetic User — Diya Kapoor",
      mappedUserIds: ["SYN-USR-102"],
    },
    {
      id: "usr-synth-103",
      email: "synth3@tkd.test",
      mobile: "+910000000103",
      displayName: "Synthetic User — Rohan Verma",
      mappedUserIds: ["SYN-USR-103"],
    },
    {
      id: "usr-synth-104",
      email: "synth4@tkd.test",
      mobile: "+910000000104",
      displayName: "Synthetic User — Kavya Nair",
      mappedUserIds: ["SYN-USR-104"],
    },
    {
      id: "usr-synth-105",
      email: "synth5@tkd.test",
      mobile: "+910000000105",
      displayName: "Synthetic User — Vikram Singh",
      mappedUserIds: ["SYN-USR-105"],
    },
  ];
  const pwHash = hashPassword(DEFAULT_DEMO_PASSWORDS.user);
  return syntheticSpecs.map((spec) => ({
    id: spec.id,
    email: spec.email,
    mobile: spec.mobile,
    displayName: spec.displayName,
    role: "USER",
    status: "ACTIVE",
    accountType: "SYNTHETIC_TEST_ACCOUNT",
    isDevAccount: true,
    isSyntheticTestAccount: true,
    mappedUserIds: spec.mappedUserIds,
    notes: `SYNTHETIC TEST USER (non-production) mapped strictly by User ID ${spec.mappedUserIds[0]}, never by Label.`,
    passwordHash: pwHash,
    createdAt: now,
    updatedAt: now,
  }));
}

function createSeedUsers() {
  const now = new Date().toISOString();
  return [
    {
      id: "usr-dev-admin",
      email: "admin@tkd.dev",
      mobile: "+910000000001",
      displayName: "TKD Admin (Dev Test)",
      role: "ADMIN",
      status: "ACTIVE",
      accountType: "DEV_TEST_ACCOUNT",
      isDevAccount: true,
      mappedUserIds: [],
      notes: "Development/test Admin account with access to all demo records & mapping tools.",
      passwordHash: hashPassword(DEFAULT_DEMO_PASSWORDS.admin),
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "usr-dev-hr",
      email: "user1@tkd.dev",
      mobile: "+910000000002",
      displayName: "Dev User A (HR Music)",
      role: "USER",
      status: "ACTIVE",
      accountType: "DEV_TEST_ACCOUNT",
      isDevAccount: true,
      mappedUserIds: ["HR Music"],
      notes: "Non-production test customer account mapped to demo User ID 'HR Music'.",
      passwordHash: hashPassword(DEFAULT_DEMO_PASSWORDS.user),
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "usr-dev-tkd",
      email: "user2@tkd.dev",
      mobile: "+910000000003",
      displayName: "Dev User B (True Knock Digital)",
      role: "USER",
      status: "ACTIVE",
      accountType: "DEV_TEST_ACCOUNT",
      isDevAccount: true,
      mappedUserIds: ["True Knock Digital"],
      notes: "Non-production test customer account mapped to demo User ID 'True Knock Digital'.",
      passwordHash: hashPassword(DEFAULT_DEMO_PASSWORDS.user),
      createdAt: now,
      updatedAt: now,
    },
    ...createSyntheticUsers(now),
    {
      id: "usr-dev-pending",
      email: "pending@tkd.dev",
      mobile: "+910000000004",
      displayName: "Unmapped Dev User",
      role: "USER",
      status: "ACTIVE",
      accountType: "DEV_TEST_ACCOUNT",
      isDevAccount: true,
      mappedUserIds: [],
      notes: "Unmapped test user used to verify pending-mapping restriction (0 records visible).",
      passwordHash: hashPassword(DEFAULT_DEMO_PASSWORDS.user),
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function ensureSyntheticUsersPresent(users) {
  let added = false;
  const existingIds = new Set(users.map((u) => u.id));
  const existingEmails = new Set(users.map((u) => u.email.toLowerCase()));
  for (const synth of createSyntheticUsers()) {
    if (!existingIds.has(synth.id) && !existingEmails.has(synth.email.toLowerCase())) {
      users.push(synth);
      added = true;
    }
  }
  return added;
}

export async function createRoyaltyStore({
  storeFilePath,
  csvFixturePath,
  requestOrigin,
} = {}) {
  const isVercel = Boolean(process.env.VERCEL);
  const pgUrl = storeFilePath ? "" : getPostgresConnectionString();
  const pgDriver = pgUrl ? await createPostgresPersistence(pgUrl) : null;

  const effectiveFilePath =
    storeFilePath ||
    (isVercel
      ? path.join(os.tmpdir(), "tkd-royalty-store.json")
      : path.resolve(process.cwd(), "server", "data", "tkd-royalty-store.json"));

  const storageMode = pgDriver
    ? "postgres"
    : isVercel
    ? "vercel-ephemeral"
    : "local-file";

  if (!pgDriver) {
    try {
      fs.mkdirSync(path.dirname(effectiveFilePath), { recursive: true });
    } catch {
      // fallback safely if parent fs is restricted
    }
  }

  async function parseDemoCsvRecords() {
    let rawCsv = "";
    const resolvedCsvPath = resolveCsvPath(csvFixturePath);
    if (resolvedCsvPath) {
      rawCsv = fs.readFileSync(resolvedCsvPath, "utf8");
    } else if (requestOrigin) {
      const resp = await fetch(`${requestOrigin}/Metadata-Format.csv`);
      if (!resp.ok) {
        throw new Error(`Unable to fetch Metadata-Format.csv from ${requestOrigin} (${resp.status})`);
      }
      rawCsv = await resp.text();
    } else {
      throw new Error("Demo CSV Metadata-Format.csv not found in fixtures/, public/, or dist/.");
    }

    const parsed = await parseAndValidateFile(
      {
        name: "Metadata-Format.csv",
        text: async () => rawCsv,
      },
      [],
      "replace"
    );
    return {
      records: parsed.validRecords,
      datasetMeta: {
        sourceType: "demo-working",
        dataClassification: "demo",
        isDemo: true,
        label: "Demo Working Dataset (Metadata-Format.csv — Non-Production)",
        fileName: "Metadata-Format.csv",
        importedAt: new Date().toISOString(),
        summary: {
          totalRecords: parsed.totalRecords,
          validCount: parsed.validCount,
          invalidCount: parsed.invalidCount,
          duplicateCount: parsed.duplicateCount,
        },
      },
    };
  }

  async function parseSyntheticCsvRecords() {
    let rawCsv = "";
    const resolvedPath = resolveCsvPath(null, "TKD_Synthetic_Test_Metadata.csv");
    if (resolvedPath) {
      rawCsv = fs.readFileSync(resolvedPath, "utf8");
    } else if (requestOrigin) {
      const resp = await fetch(`${requestOrigin}/TKD_Synthetic_Test_Metadata.csv`);
      if (!resp.ok) {
        throw new Error(
          `Unable to fetch TKD_Synthetic_Test_Metadata.csv from ${requestOrigin} (${resp.status})`
        );
      }
      rawCsv = await resp.text();
    } else {
      throw new Error(
        "Synthetic CSV TKD_Synthetic_Test_Metadata.csv not found in fixtures/, public/, or dist/."
      );
    }

    const parsed = await parseAndValidateFile(
      {
        name: "TKD_Synthetic_Test_Metadata.csv",
        text: async () => rawCsv,
      },
      [],
      "replace"
    );
    return {
      records: parsed.validRecords,
      datasetMeta: {
        sourceType: "synthetic-test",
        dataClassification: "synthetic",
        isDemo: true,
        isSynthetic: true,
        label: "Synthetic Test Dataset (TKD_Synthetic_Test_Metadata.csv — SYNTHETIC TEST DATA)",
        fileName: "TKD_Synthetic_Test_Metadata.csv",
        importedAt: new Date().toISOString(),
        summary: {
          totalRecords: parsed.totalRecords,
          validCount: parsed.validCount,
          invalidCount: parsed.invalidCount,
          duplicateCount: parsed.duplicateCount,
        },
      },
    };
  }

  let state;
  let needsAuthPersist = false;
  if (pgDriver) {
    const dbState = await pgDriver.loadAll();
    const hadUsers = Array.isArray(dbState.users) && dbState.users.length > 0;
    const hadSecret = Boolean(dbState.sessionSecret);
    needsAuthPersist = !hadUsers || !hadSecret;
    state = {
      sessionSecret: dbState.sessionSecret || getDefaultSessionSecret(false),
      datasetMeta: dbState.datasetMeta || null,
      records: dbState.records || [],
      importHistory: dbState.importHistory || [],
      users: hadUsers ? dbState.users : createSeedUsers(),
      accessRequests: dbState.accessRequests || [],
      auditLogs: dbState.auditLogs || [],
      revokedSids: dbState.revokedSids || [],
    };
  } else if (fs.existsSync(effectiveFilePath)) {
    const raw = JSON.parse(fs.readFileSync(effectiveFilePath, "utf8"));
    state = {
      sessionSecret: raw.sessionSecret || getDefaultSessionSecret(isVercel),
      datasetMeta: raw.datasetMeta || null,
      records: Array.isArray(raw.records) ? raw.records.map(hydrateRecord) : [],
      importHistory: Array.isArray(raw.importHistory) ? raw.importHistory : [],
      users: Array.isArray(raw.users) && raw.users.length > 0 ? raw.users : createSeedUsers(),
      accessRequests: Array.isArray(raw.accessRequests) ? raw.accessRequests : [],
      auditLogs: Array.isArray(raw.auditLogs) ? raw.auditLogs : [],
      revokedSids: Array.isArray(raw.revokedSids) ? raw.revokedSids : [],
    };
  } else {
    state = {
      sessionSecret: getDefaultSessionSecret(isVercel),
      datasetMeta: null,
      records: [],
      importHistory: [],
      users: createSeedUsers(),
      accessRequests: [],
      auditLogs: [],
      revokedSids: [],
    };
  }

  let datasetNeedsSeedPersist = false;

  // Ensure non-production test environments include the 5 synthetic user identities non-destructively
  if (state.datasetMeta?.dataClassification !== "production") {
    if (ensureSyntheticUsersPresent(state.users)) {
      needsAuthPersist = true;
    }
  }

  const defaultSource = csvFixturePath
    ? "demo"
    : String(process.env.DEFAULT_DATA_SOURCE || "synthetic").trim().toLowerCase();

  const wasUntouchedSystemDemo =
    state.records.length > 0 &&
    defaultSource !== "demo" &&
    state.datasetMeta?.dataClassification === "demo" &&
    state.importHistory.length === 1 &&
    state.importHistory[0]?.actor === "system" &&
    state.importHistory[0]?.name === "Metadata-Format.csv";

  // Seed default working dataset automatically if no active dataset is loaded
  // (or if only an untouched old system-seeded demo store exists).
  // Uses TKD_Synthetic_Test_Metadata.csv (2,520 rows) by default so fresh local boots
  // and Vercel serverless cold starts work immediately without manual switching, while
  // preserving Metadata-Format.csv (8,460 rows) when csvFixturePath or DEFAULT_DATA_SOURCE=demo is set.
  if (state.records.length === 0 || wasUntouchedSystemDemo) {
    if (defaultSource === "demo") {
      const demo = await parseDemoCsvRecords();
      state.records = demo.records;
      state.datasetMeta = demo.datasetMeta;
      state.importHistory.unshift({
        name: "Metadata-Format.csv",
        added: demo.records.length,
        invalid: demo.datasetMeta.summary.invalidCount,
        duplicates: demo.datasetMeta.summary.duplicateCount,
        mode: "replace",
        classification: "demo",
        when: demo.datasetMeta.importedAt,
        result: "Restored Demo Working Dataset",
        actor: "system",
      });
    } else {
      const synthetic = await parseSyntheticCsvRecords();
      state.records = synthetic.records;
      state.datasetMeta = synthetic.datasetMeta;
      state.importHistory.unshift({
        name: "TKD_Synthetic_Test_Metadata.csv",
        added: synthetic.records.length,
        invalid: synthetic.datasetMeta.summary.invalidCount,
        duplicates: synthetic.datasetMeta.summary.duplicateCount,
        mode: "replace",
        classification: synthetic.datasetMeta.dataClassification,
        when: synthetic.datasetMeta.importedAt,
        result: "Loaded Default Synthetic Test Dataset",
        actor: "system",
      });
    }
    datasetNeedsSeedPersist = true;
  }

  async function persist({ includeDataset = true } = {}) {
    if (pgDriver) {
      await pgDriver.saveAuthAndMeta(state);
      if (includeDataset) {
        await pgDriver.saveDataset(state);
      }
      return;
    }

    try {
      const serializable = {
        sessionSecret: state.sessionSecret,
        datasetMeta: state.datasetMeta,
        records: state.records.map(serializeRecord),
        importHistory: state.importHistory.slice(0, 50),
        users: state.users,
        accessRequests: state.accessRequests.slice(0, 100),
        auditLogs: state.auditLogs.slice(0, 200),
        revokedSids: state.revokedSids.slice(-200),
      };
      const tmpPath = `${effectiveFilePath}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(serializable), "utf8");
      fs.renameSync(tmpPath, effectiveFilePath);
    } catch {
      // Preserve in-memory serverless execution if filesystem is read-only
    }
  }

  if (datasetNeedsSeedPersist || needsAuthPersist || !pgDriver) {
    await persist({ includeDataset: !pgDriver || datasetNeedsSeedPersist });
  }

  function addAuditLog(actor, action, target, details = "") {
    state.auditLogs.unshift({
      id: crypto.randomUUID(),
      when: new Date().toISOString(),
      actorId: actor?.id || "system",
      actorEmail: actor?.email || "system",
      actorRole: actor?.role || "SYSTEM",
      action,
      target: String(target ?? ""),
      details: String(details ?? ""),
    });
    state.auditLogs = state.auditLogs.slice(0, 200);
  }

  function getAuthorizedRows(user) {
    if (!user || user.status !== "ACTIVE") return [];
    if (user.role === "ADMIN") return state.records;
    const mapped = Array.isArray(user.mappedUserIds) ? user.mappedUserIds : [];
    if (mapped.length === 0) return [];
    const allowed = new Set(mapped);
    return state.records.filter((r) => allowed.has(r.userId));
  }

  function computeUserIdMappingSummary() {
    const assignedMap = new Map();
    for (const u of state.users) {
      if (u.status === "DEACTIVATED") continue;
      for (const uid of u.mappedUserIds || []) {
        if (!assignedMap.has(uid)) assignedMap.set(uid, []);
        assignedMap.get(uid).push({
          id: u.id,
          email: u.email,
          displayName: u.displayName,
          role: u.role,
        });
      }
    }

    const byUserId = new Map();
    for (const r of state.records) {
      const uid = r.userId || "(Empty User ID)";
      let entry = byUserId.get(uid);
      if (!entry) {
        entry = {
          metadataUserId: uid,
          usersColumnValues: new Set(),
          recordCount: 0,
          streams: 0,
          royaltyScaled: 0n,
          assignedAccounts: assignedMap.get(uid) || [],
        };
        byUserId.set(uid, entry);
      }
      entry.recordCount += 1;
      entry.streams += Number(r.stream) || 0;
      entry.royaltyScaled +=
        typeof r.royaltyScaled === "bigint"
          ? r.royaltyScaled
          : BigInt(r.royaltyScaled || 0);
      if (r.user) entry.usersColumnValues.add(r.user);
    }

    const allSummaries = [...byUserId.values()]
      .map((e) => ({
        metadataUserId: e.metadataUserId,
        metadataUsers: [...e.usersColumnValues].join(", "),
        recordCount: e.recordCount,
        streams: e.streams,
        royaltyScaled: e.royaltyScaled.toString(),
        assignedAccounts: e.assignedAccounts,
        isMapped: e.assignedAccounts.length > 0,
      }))
      .sort((a, b) => b.recordCount - a.recordCount);

    return {
      allUserIds: allSummaries,
      unmappedUserIds: allSummaries.filter((x) => !x.isMapped),
    };
  }

  return {
    storageMode,
    getState: () => state,
    persist,
    parseDemoCsvRecords,
    parseSyntheticCsvRecords,
    ensureSyntheticUsersPresent: () => ensureSyntheticUsersPresent(state.users),
    addAuditLog,
    getAuthorizedRows,
    computeUserIdMappingSummary,
  };
}
