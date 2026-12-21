/**
 * Browser-side IndexedDB helper with strict Demo vs Production namespace isolation.
 * Backend storage (server/store.js) is the source of truth for multi-user RBAC data;
 * IndexedDB stores isolated client-side export/preference backups only.
 */

import {
  DATA_CLASSIFICATION_DEMO,
  DATA_CLASSIFICATION_SYNTHETIC,
  DATA_CLASSIFICATION_PRODUCTION,
} from "../config/environment.js";
import { hydrateRecord, serializeRecord } from "./analytics.js";

const DEMO_DB_NAME = "tkd_royalty_demo_db";
const PROD_DB_NAME = "tkd_royalty_prod_db";
const DB_VERSION = 1;
const STORE_NAME = "datasets";
const ACTIVE_KEY = "active_dataset";
const HISTORY_KEY = "import_history";

export function getStorageDbName(classification = DATA_CLASSIFICATION_DEMO) {
  return classification === DATA_CLASSIFICATION_PRODUCTION
    ? PROD_DB_NAME
    : DEMO_DB_NAME;
}

export function isDemoDatasetPayload(payload) {
  if (!payload || typeof payload !== "object") return false;
  return (
    payload.isDemo === true ||
    payload.isSynthetic === true ||
    payload.dataClassification === DATA_CLASSIFICATION_DEMO ||
    payload.dataClassification === DATA_CLASSIFICATION_SYNTHETIC ||
    payload.sourceType === "demo-working" ||
    payload.sourceType === "demo-imported" ||
    payload.sourceType === "synthetic-test" ||
    payload.sourceType === "demo-fixture" ||
    payload.sourceType === "reference"
  );
}

/**
 * Prevents accidentally loading demo records into a production-classified workspace,
 * while permitting active demo working data in demo/dev workspaces.
 */
export function filterAllowedDatasetForClassification(
  activeRaw,
  targetClassification = DATA_CLASSIFICATION_DEMO
) {
  if (!activeRaw) return null;
  if (
    targetClassification === DATA_CLASSIFICATION_PRODUCTION &&
    isDemoDatasetPayload(activeRaw)
  ) {
    return null;
  }
  return activeRaw;
}

function openDb(classification = DATA_CLASSIFICATION_DEMO) {
  const dbName = getStorageDbName(classification);
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is unavailable in this browser."));
      return;
    }
    const req = indexedDB.open(dbName, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Failed to open IndexedDB"));
  });
}

export async function loadPersistedState({
  classification = DATA_CLASSIFICATION_DEMO,
} = {}) {
  try {
    const db = await openDb(classification);
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);

    const [activeRaw, historyRaw] = await Promise.all([
      new Promise((res, rej) => {
        const req = store.get(ACTIVE_KEY);
        req.onsuccess = () => res(req.result || null);
        req.onerror = () => rej(req.error);
      }),
      new Promise((res, rej) => {
        const req = store.get(HISTORY_KEY);
        req.onsuccess = () => res(req.result || []);
        req.onerror = () => rej(req.error);
      }),
    ]);

    db.close();

    const safeActive = filterAllowedDatasetForClassification(
      activeRaw,
      classification
    );
    if (!safeActive) {
      return {
        activeDataset: null,
        importHistory: Array.isArray(historyRaw) ? historyRaw : [],
      };
    }

    return {
      activeDataset: {
        ...safeActive,
        records: Array.isArray(safeActive.records)
          ? safeActive.records.map(hydrateRecord)
          : [],
      },
      importHistory: Array.isArray(historyRaw) ? historyRaw : [],
    };
  } catch (err) {
    return {
      activeDataset: null,
      importHistory: [],
      storageWarning: err.message,
    };
  }
}

export async function saveDatasetState(
  dataset,
  { classification = DATA_CLASSIFICATION_DEMO } = {}
) {
  if (
    classification === DATA_CLASSIFICATION_PRODUCTION &&
    isDemoDatasetPayload(dataset)
  ) {
    throw new Error(
      "Blocked: Cannot persist demo data inside production storage namespace."
    );
  }

  const db = await openDb(classification);
  const payload = {
    sourceType: dataset.sourceType,
    dataClassification: classification,
    isDemo: Boolean(dataset.isDemo),
    label: dataset.label,
    fileName: dataset.fileName || "",
    importedAt: dataset.importedAt || new Date().toISOString(),
    summary: dataset.summary || null,
    records: (dataset.records || []).map(serializeRecord),
  };

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    store.put(payload, ACTIVE_KEY);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error("Failed to persist dataset in IndexedDB"));
    };
  });
}

export async function saveImportHistory(
  history,
  { classification = DATA_CLASSIFICATION_DEMO } = {}
) {
  const db = await openDb(classification);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    store.put(history, HISTORY_KEY);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error("Failed to persist import history"));
    };
  });
}
