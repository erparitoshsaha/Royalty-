import { hydrateAnalytics, hydrateRecord } from "./analytics.js";
import { buildRejectedRowsCsvText } from "./importer.js";

async function apiFetch(url, options = {}) {
  const res = await fetch(url, {
    credentials: "include",
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {}),
    },
  });
  const contentType = res.headers.get("content-type") || "";
  const isJson = contentType.includes("application/json");
  const data = isJson ? await res.json() : await res.text();
  if (!res.ok) {
    const err = new Error(
      (isJson && data?.error) || `Request failed (${res.status})`
    );
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

function buildFilterParams(filters = {}, extra = {}) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...filters, ...extra })) {
    if (v !== undefined && v !== null && v !== "" && v !== "ALL") {
      params.set(k, String(v));
    }
  }
  return params.toString();
}

export async function fileToUploadPayload(file) {
  const lower = (file.name || "").toLowerCase();
  if (lower.endsWith(".csv")) {
    return {
      fileName: file.name,
      csvText: await file.text(),
    };
  }
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return {
    fileName: file.name,
    base64Content: btoa(binary),
  };
}

export const fetchSession = () => apiFetch("/api/auth/session");

export const loginWithPassword = (identifier, password) =>
  apiFetch("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ identifier, password }),
  });

export const loginWithDevSession = (emailOrId) =>
  apiFetch("/api/auth/dev-session", {
    method: "POST",
    body: JSON.stringify({ email: emailOrId }),
  });

export const logoutSession = () =>
  apiFetch("/api/auth/logout", { method: "POST" });

export const submitAccessRequest = (payload) =>
  apiFetch("/api/auth/request-access", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export async function fetchRoyaltySummary(filters) {
  const qs = buildFilterParams(filters);
  const res = await apiFetch(`/api/royalty/summary${qs ? `?${qs}` : ""}`);
  return {
    ...res,
    analytics: hydrateAnalytics(res.analytics),
  };
}

export async function fetchRoyaltyTransactions(filters, tableState) {
  const qs = buildFilterParams(filters, tableState);
  const res = await apiFetch(`/api/royalty/transactions${qs ? `?${qs}` : ""}`);
  return {
    ...res,
    rows: Array.isArray(res.rows) ? res.rows.map(hydrateRecord) : [],
  };
}

export async function fetchExportWorkbookData(filters) {
  const chunkLimit = 2000;
  let offset = 0;
  let totalRows = null;
  let allRows = [];
  let analytics = null;
  let datasetMeta = null;

  while (totalRows === null || offset < totalRows) {
    const qs = buildFilterParams(filters, { offset, limit: chunkLimit });
    const res = await apiFetch(`/api/royalty/export/workbook-data?${qs}`);
    if (res.analytics) analytics = hydrateAnalytics(res.analytics);
    if (res.datasetMeta) datasetMeta = res.datasetMeta;
    const chunkRows = Array.isArray(res.rows) ? res.rows.map(hydrateRecord) : [];
    allRows = allRows.concat(chunkRows);
    totalRows = typeof res.totalRows === "number" ? res.totalRows : chunkRows.length;
    if (chunkRows.length === 0) break;
    offset += chunkRows.length;
  }

  return {
    rows: allRows,
    analytics,
    datasetMeta,
  };
}

function hydrateComparison(comp) {
  if (!comp) return null;
  return {
    ...comp,
    previousRoyaltyScaled: BigInt(comp.previousRoyaltyScaled ?? "0"),
    royaltyDiffScaled: BigInt(comp.royaltyDiffScaled ?? "0"),
  };
}

export async function fetchPeriodAnalytics(params = {}) {
  const qs = buildFilterParams(params);
  const res = await apiFetch(`/api/royalty/period-analytics${qs ? `?${qs}` : ""}`);
  if (!res.hasReportingPeriod) {
    return res;
  }
  return {
    ...res,
    monthly: res.monthly
      ? {
          ...res.monthly,
          analytics: hydrateAnalytics(res.monthly.analytics),
          comparison: hydrateComparison(res.monthly.comparison),
          trend: (res.monthly.trend || []).map((m) => ({
            ...m,
            royaltyScaled: BigInt(m.royaltyScaled ?? "0"),
          })),
        }
      : null,
    yearly: res.yearly
      ? {
          ...res.yearly,
          analytics: hydrateAnalytics(res.yearly.analytics),
          comparison: hydrateComparison(res.yearly.comparison),
          calendarMonths: (res.yearly.calendarMonths || []).map((m) => ({
            ...m,
            royaltyScaled: BigInt(m.royaltyScaled ?? "0"),
          })),
        }
      : null,
  };
}

export function getCsvExportDownloadUrl(filters) {
  const qs = buildFilterParams(filters);
  return `/api/royalty/export/csv${qs ? `?${qs}` : ""}`;
}

export const fetchAdminUsers = () => apiFetch("/api/admin/users");

export const createAdminUser = (payload) =>
  apiFetch("/api/admin/users", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const updateAdminUser = (id, payload) =>
  apiFetch(`/api/admin/users/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });

export async function fetchAdminUserAnalytics(id) {
  const res = await apiFetch(`/api/admin/users/${encodeURIComponent(id)}/analytics`);
  return {
    ...res,
    analytics: hydrateAnalytics(res.analytics),
  };
}

export const resolveAccessRequest = (id, payload) =>
  apiFetch(`/api/admin/access-requests/${encodeURIComponent(id)}/resolve`, {
    method: "POST",
    body: JSON.stringify(payload),
  });

export async function previewDatasetOnServer(filePayload, importMode, dataClassification) {
  const res = await apiFetch("/api/admin/dataset/preview", {
    method: "POST",
    body: JSON.stringify({
      ...filePayload,
      importMode,
      dataClassification,
    }),
  });
  return {
    ...res,
    validRecords: Array.isArray(res.validSample) ? res.validSample.map(hydrateRecord) : [],
    downloadRejectedCsv: () => {
      const text = res.rejectedCsv || buildRejectedRowsCsvText(res);
      if (!text) return;
      const baseName = (res.fileName || "import").replace(/\.[^.]+$/, "");
      const blob = new Blob([text], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${baseName}_rejected_rows.csv`;
      link.click();
      URL.revokeObjectURL(url);
    },
  };
}

export const commitDatasetOnServer = (filePayload, importMode, dataClassification) =>
  apiFetch("/api/admin/dataset/import", {
    method: "POST",
    body: JSON.stringify({
      ...filePayload,
      importMode,
      dataClassification,
    }),
  });

export const restoreDemoDatasetOnServer = () =>
  apiFetch("/api/admin/dataset/restore-demo", {
    method: "POST",
  });

export const switchDatasetSourceOnServer = (source, confirmReplaceProduction = false) =>
  apiFetch("/api/admin/dataset/switch-source", {
    method: "POST",
    body: JSON.stringify({ source, confirmReplaceProduction }),
  });
