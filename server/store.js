import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { parseAndValidateFile } from "../src/utils/importer.js";
import { hydrateRecord, serializeRecord } from "../src/utils/analytics.js";
import { hashPassword } from "./auth.js";

const DEFAULT_DEMO_PASSWORDS = {
  admin: "AdminDemo#2026",
  user: "UserDemo#2026",
};

function resolveCsvPath(customPath) {
  const candidates = [
    customPath,
    path.resolve(process.cwd(), "public", "Metadata-Format.csv"),
    path.resolve(process.cwd(), "fixtures", "Metadata-Format.csv"),
  ].filter(Boolean);

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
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

export async function createRoyaltyStore({
  storeFilePath = path.resolve(process.cwd(), "server", "data", "tkd-royalty-store.json"),
  csvFixturePath,
} = {}) {
  const resolvedCsvPath = resolveCsvPath(csvFixturePath);
  const storeDir = path.dirname(storeFilePath);
  fs.mkdirSync(storeDir, { recursive: true });

  async function parseDemoCsvRecords() {
    if (!resolvedCsvPath) {
      throw new Error("Demo CSV Metadata-Format.csv not found in public/ or fixtures/.");
    }
    const rawCsv = fs.readFileSync(resolvedCsvPath, "utf8");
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

  let state;
  if (fs.existsSync(storeFilePath)) {
    const raw = JSON.parse(fs.readFileSync(storeFilePath, "utf8"));
    state = {
      sessionSecret: raw.sessionSecret || crypto.randomBytes(32).toString("hex"),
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
      sessionSecret: crypto.randomBytes(32).toString("hex"),
      datasetMeta: null,
      records: [],
      importHistory: [],
      users: createSeedUsers(),
      accessRequests: [],
      auditLogs: [],
      revokedSids: [],
    };
  }

  // Restore all 8,460 demo records automatically if no active dataset is loaded
  if (state.records.length === 0 && resolvedCsvPath) {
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
  }

  function persist() {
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
    const tmpPath = `${storeFilePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(serializable), "utf8");
    fs.renameSync(tmpPath, storeFilePath);
  }

  persist();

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
      entry.royaltyScaled += typeof r.royaltyScaled === "bigint"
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
    getState: () => state,
    persist,
    parseDemoCsvRecords,
    addAuditLog,
    getAuthorizedRows,
    computeUserIdMappingSummary,
  };
}
