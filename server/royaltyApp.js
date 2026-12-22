import crypto from "node:crypto";
import { METADATA_HEADERS, recordToSourceObject } from "../src/schema/metadataSchema.js";
import { serializeCsv } from "../src/utils/csvParser.js";
import {
  computeAnalytics,
  serializeAnalytics,
  serializeRecord,
} from "../src/utils/analytics.js";
import {
  extractCascadedFilterOptions,
  extractFilterOptions,
  filterTransactions,
  sortTransactions,
} from "../src/utils/filters.js";
import {
  computePeriodComparison,
  getPeriodOptions,
  matchesReportingMonth,
  matchesReportingYear,
  MONTH_FULL_NAMES,
  MONTH_SHORT_NAMES,
} from "../src/utils/period.js";
import {
  exportRejectedRowsCsv,
  parseAndValidateFile,
} from "../src/utils/importer.js";
import {
  clearSessionCookie,
  hashPassword,
  parseCookies,
  sanitizeUser,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from "./auth.js";
import { createRoyaltyStore } from "./store.js";

const MAX_BODY_BYTES = 32 * 1024 * 1024;

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(body);
}

function readJsonBody(req) {
  // Vercel @vercel/node pre-parses JSON payloads into req.body before handler runs
  if (req.body !== undefined && req.body !== null) {
    if (Buffer.isBuffer(req.body)) {
      const text = req.body.toString("utf8").trim();
      return Promise.resolve(text ? JSON.parse(text) : {});
    }
    if (typeof req.body === "string") {
      const text = req.body.trim();
      return Promise.resolve(text ? JSON.parse(text) : {});
    }
    if (typeof req.body === "object") {
      return Promise.resolve(req.body);
    }
  }

  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error("Request payload too large (limit 32MB)."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new Error("Invalid JSON request body."));
      }
    });
    req.on("error", reject);
  });
}

function parseQueryFilters(searchParams) {
  return {
    country: searchParams.get("country") || "ALL",
    label: searchParams.get("label") || "ALL",
    userId: searchParams.get("userId") || "ALL",
    productType: searchParams.get("productType") || "ALL",
    song: searchParams.get("song") || "ALL",
    artist: searchParams.get("artist") || "ALL",
    isrc: searchParams.get("isrc") || "ALL",
    album: searchParams.get("album") || "ALL",
    dspPlatform: searchParams.get("dspPlatform") || "ALL",
    royaltyMonth: searchParams.get("royaltyMonth") || "ALL",
    royaltyYear: searchParams.get("royaltyYear") || "ALL",
    monthNum: searchParams.get("monthNum") || "ALL",
    q: searchParams.get("q") || "",
    includeCountryInSearch: searchParams.get("includeCountryInSearch") === "true",
  };
}

function makeUploadedFileMock({ fileName, csvText, base64Content }) {
  if (typeof csvText === "string" && csvText.length > 0) {
    return {
      name: fileName || "upload.csv",
      text: async () => csvText,
    };
  }
  if (typeof base64Content === "string" && base64Content.length > 0) {
    const buf = Buffer.from(base64Content, "base64");
    return {
      name: fileName || "upload.xlsx",
      text: async () => buf.toString("utf8"),
      arrayBuffer: async () =>
        buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    };
  }
  return null;
}

function findMappingConflicts(users, mappedUserIds, excludeUserId = null) {
  const conflicts = [];
  for (const uid of mappedUserIds) {
    for (const u of users) {
      if (u.id === excludeUserId || u.status === "DEACTIVATED") continue;
      if (Array.isArray(u.mappedUserIds) && u.mappedUserIds.includes(uid)) {
        conflicts.push({
          metadataUserId: uid,
          existingUserId: u.id,
          existingEmail: u.email,
          existingDisplayName: u.displayName,
        });
      }
    }
  }
  return conflicts;
}

function resolveApiUrl(req) {
  const rawUrl = req.url || "/";
  const parsedUrl = new URL(rawUrl, "http://localhost");
  const rewrittenPath = parsedUrl.searchParams.get("__apiPath");
  if (rewrittenPath !== null) {
    parsedUrl.searchParams.delete("__apiPath");
    parsedUrl.pathname = `/api/${rewrittenPath.replace(/^\/+/, "")}`;
  }
  return parsedUrl;
}

/**
 * Creates a reusable Node HTTP / Connect / Vercel Serverless handler enforcing
 * authentication, RBAC, per-User-ID data scoping, and Demo vs Production separation.
 */
export function createRoyaltyApiMiddleware(options = {}) {
  let storePromise = null;
  function getStore(req) {
    if (!storePromise) {
      const proto = String(req?.headers?.["x-forwarded-proto"] || "http")
        .split(",")[0]
        .trim();
      const host = String(req?.headers?.host || "").trim();
      const requestOrigin = host ? `${proto}://${host}` : undefined;
      storePromise = createRoyaltyStore({ ...options, requestOrigin }).catch((err) => {
        storePromise = null;
        throw err;
      });
    }
    return storePromise;
  }

  return async function handleApiRequest(req, res, next) {
    const parsedUrl = resolveApiUrl(req);
    const pathname = parsedUrl.pathname;
    if (!pathname.startsWith("/api/") && pathname !== "/api") {
      if (typeof next === "function") return next();
      return false;
    }

    const store = await getStore(req);
    const state = store.getState();
    const method = (req.method || "GET").toUpperCase();

    function extractToken() {
      const authHeader = req.headers.authorization || "";
      if (authHeader.startsWith("Bearer ")) {
        return authHeader.slice(7).trim();
      }
      const cookies = parseCookies(req.headers.cookie);
      return cookies[SESSION_COOKIE_NAME] || null;
    }

    function getSessionAuth() {
      const token = extractToken();
      if (!token) return null;
      const verified = verifySessionToken(token, state.sessionSecret);
      if (!verified) return null;
      if (state.revokedSids.includes(verified.sid)) return null;
      const user = state.users.find((u) => u.id === verified.userId);
      if (!user || user.status !== "ACTIVE") return null;
      return { user, sid: verified.sid };
    }

    function requireAuth() {
      const auth = getSessionAuth();
      if (!auth) {
        sendJson(res, 401, {
          error: "Authentication required. Please sign in to access royalty analytics.",
        });
        return null;
      }
      return auth;
    }

    function requireAdmin() {
      const auth = requireAuth();
      if (!auth) return null;
      if (auth.user.role !== "ADMIN") {
        sendJson(res, 403, {
          error: "Forbidden: Administrator role is required for this endpoint.",
        });
        return null;
      }
      return auth;
    }

    function checkAndGetScopedRows(user, filters) {
      if (user.role !== "ADMIN") {
        const mapped = user.mappedUserIds || [];
        if (
          filters.userId &&
          filters.userId !== "ALL" &&
          !mapped.includes(filters.userId)
        ) {
          sendJson(res, 403, {
            error:
              "Forbidden: Cannot filter or query metadata User IDs outside your assigned account mappings.",
          });
          return null;
        }
      }
      const authorizedRows = store.getAuthorizedRows(user);
      const filteredRows = filterTransactions(authorizedRows, filters);
      const mappingStatus =
        user.role === "ADMIN"
          ? "ADMIN_ALL_RECORDS"
          : (user.mappedUserIds || []).length > 0
          ? "MAPPED_ACTIVE"
          : "UNMAPPED_PENDING";

      return { authorizedRows, filteredRows, mappingStatus };
    }

    try {
      // GET /api/health
      if (method === "GET" && pathname === "/api/health") {
        return sendJson(res, 200, {
          ok: true,
          datasetMeta: state.datasetMeta,
          totalRecords: state.records.length,
          storageMode: store.storageMode,
          authMode: "dev-multi-user-session",
        });
      }

      // GET /api/auth/session
      if (method === "GET" && pathname === "/api/auth/session") {
        const auth = getSessionAuth();
        const allowDevQuick =
          state.datasetMeta?.dataClassification !== "production";
        const devAccounts = allowDevQuick
          ? state.users
              .filter((u) => u.isDevAccount && u.status === "ACTIVE")
              .map((u) => ({
                id: u.id,
                email: u.email,
                displayName: u.displayName,
                role: u.role,
                accountType: u.accountType,
                isSyntheticTestAccount: Boolean(u.isSyntheticTestAccount),
                mappedUserIds: u.mappedUserIds,
              }))
          : [];
        return sendJson(res, 200, {
          authenticated: Boolean(auth),
          user: auth ? sanitizeUser(auth.user) : null,
          datasetMeta: state.datasetMeta,
          storageMode: store.storageMode,
          devSessionEnabled: allowDevQuick,
          devAccounts,
          externalAuthNotice:
            "Development multi-user auth is active for testing with demo data. KHRONIQ SMS OTP & production TKD VPS customer DB remain separate production integrations.",
        });
      }

      // POST /api/auth/login
      if (method === "POST" && pathname === "/api/auth/login") {
        const body = await readJsonBody(req);
        const identifier = String(body.identifier || body.email || "").trim().toLowerCase();
        const password = String(body.password || "");
        const user = state.users.find(
          (u) =>
            u.email.toLowerCase() === identifier ||
            u.mobile === identifier ||
            u.id === identifier
        );
        if (!user || !verifyPassword(password, user.passwordHash)) {
          store.addAuditLog(
            null,
            "LOGIN_DENIED",
            identifier || "(empty)",
            "Invalid credentials"
          );
          await store.persist({ includeDataset: false });
          return sendJson(res, 401, { error: "Invalid email/identifier or password." });
        }
        if (user.status !== "ACTIVE") {
          store.addAuditLog(user, "LOGIN_DENIED", user.email, "Account deactivated");
          await store.persist({ includeDataset: false });
          return sendJson(res, 403, {
            error: "Account is deactivated. Contact your TKD administrator.",
          });
        }
        const signed = signSessionToken({ userId: user.id }, state.sessionSecret);
        setSessionCookie(res, signed.token, req);
        store.addAuditLog(user, "LOGIN_SUCCESS", user.email, `Role=${user.role}`);
        await store.persist({ includeDataset: false });
        return sendJson(res, 200, {
          user: sanitizeUser(user),
          token: signed.token,
        });
      }

      // POST /api/auth/dev-session (strictly for seeded DEV_TEST_ACCOUNT when demo data is active)
      if (method === "POST" && pathname === "/api/auth/dev-session") {
        if (state.datasetMeta?.dataClassification === "production") {
          return sendJson(res, 403, {
            error:
              "Development quick sign-in is disabled while production data classification is active.",
          });
        }
        const body = await readJsonBody(req);
        const targetId = String(body.userId || body.email || "").trim();
        const user = state.users.find(
          (u) => u.id === targetId || u.email.toLowerCase() === targetId.toLowerCase()
        );
        if (!user || !user.isDevAccount || user.status !== "ACTIVE") {
          return sendJson(res, 403, {
            error: "Dev session is restricted to active seeded development test accounts.",
          });
        }
        const signed = signSessionToken({ userId: user.id }, state.sessionSecret);
        setSessionCookie(res, signed.token, req);
        store.addAuditLog(
          user,
          "DEV_TEST_SESSION",
          user.email,
          `Role=${user.role} (non-production demo session)`
        );
        await store.persist({ includeDataset: false });
        return sendJson(res, 200, {
          user: sanitizeUser(user),
          token: signed.token,
        });
      }

      // POST /api/auth/logout
      if (method === "POST" && pathname === "/api/auth/logout") {
        const auth = getSessionAuth();
        if (auth) {
          state.revokedSids.push(auth.sid);
          await store.persist({ includeDataset: false });
        }
        clearSessionCookie(res, req);
        return sendJson(res, 200, { ok: true });
      }

      // POST /api/auth/request-access (does NOT grant automatic royalty access)
      if (method === "POST" && pathname === "/api/auth/request-access") {
        const body = await readJsonBody(req);
        const name = String(body.name || "").trim();
        const email = String(body.email || "").trim();
        const mobile = String(body.mobile || "").trim();
        const requestedUserIdNote = String(body.requestedUserIdNote || "").trim();
        const reason = String(body.reason || "").trim();
        if (!name || !email) {
          return sendJson(res, 400, { error: "Full name and email are required." });
        }
        const requestEntry = {
          id: `req-${crypto.randomUUID().slice(0, 8)}`,
          name,
          email,
          mobile,
          requestedUserIdNote,
          reason,
          status: "PENDING_APPROVAL",
          createdAt: new Date().toISOString(),
        };
        state.accessRequests.unshift(requestEntry);
        store.addAuditLog(null, "ACCESS_REQUESTED", email, requestedUserIdNote);
        await store.persist({ includeDataset: false });
        return sendJson(res, 201, {
          ok: true,
          request: requestEntry,
          message:
            "Access request submitted for administrator review. No royalty records are accessible until approved and mapped.",
        });
      }

      // GET /api/royalty/summary
      if (method === "GET" && pathname === "/api/royalty/summary") {
        const auth = requireAuth();
        if (!auth) return;
        const filters = parseQueryFilters(parsedUrl.searchParams);
        const scoped = checkAndGetScopedRows(auth.user, filters);
        if (!scoped) return;

        const analytics = computeAnalytics(scoped.filteredRows);
        const filterOptions = extractFilterOptions(scoped.authorizedRows);
        const scopedOptions = extractCascadedFilterOptions(
          scoped.authorizedRows,
          filters
        );

        return sendJson(res, 200, {
          analytics: serializeAnalytics(analytics),
          filterOptions,
          scopedOptions,
          matchedCount: scoped.filteredRows.length,
          authorizedCount: scoped.authorizedRows.length,
          totalDatasetCount:
            auth.user.role === "ADMIN" ? state.records.length : undefined,
          mappingStatus: scoped.mappingStatus,
          datasetMeta: state.datasetMeta,
          storageMode: store.storageMode,
          importHistory:
            auth.user.role === "ADMIN" ? state.importHistory : [],
        });
      }

      // GET /api/royalty/transactions
      if (method === "GET" && pathname === "/api/royalty/transactions") {
        const auth = requireAuth();
        if (!auth) return;
        const filters = parseQueryFilters(parsedUrl.searchParams);
        const scoped = checkAndGetScopedRows(auth.user, filters);
        if (!scoped) return;

        const sortKey = parsedUrl.searchParams.get("sortKey") || "royalty";
        const sortDir = parsedUrl.searchParams.get("sortDir") || "desc";
        const page = Math.max(1, Number(parsedUrl.searchParams.get("page") || 1));
        const pageSize = Math.min(
          500,
          Math.max(1, Number(parsedUrl.searchParams.get("pageSize") || 15))
        );

        const sorted = sortTransactions(scoped.filteredRows, sortKey, sortDir);
        const totalRows = sorted.length;
        const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));
        const safePage = Math.min(page, totalPages);
        const slice = sorted.slice(
          (safePage - 1) * pageSize,
          safePage * pageSize
        );

        return sendJson(res, 200, {
          rows: slice.map(serializeRecord),
          totalRows,
          page: safePage,
          pageSize,
          totalPages,
          mappingStatus: scoped.mappingStatus,
        });
      }

      // GET /api/royalty/period-analytics (server-scoped Monthly & Yearly breakdowns + comparisons)
      if (method === "GET" && pathname === "/api/royalty/period-analytics") {
        const auth = requireAuth();
        if (!auth) return;
        const filters = parseQueryFilters(parsedUrl.searchParams);
        const scoped = checkAndGetScopedRows(auth.user, { ...filters, royaltyMonth: "ALL", royaltyYear: "ALL" });
        if (!scoped) return;

        const authorizedRows = scoped.authorizedRows;
        const { months, years } = getPeriodOptions(authorizedRows);

        if (months.length === 0 && years.length === 0) {
          return sendJson(res, 200, {
            hasReportingPeriod: false,
            availableYears: [],
            availableMonths: [],
            monthly: null,
            yearly: null,
            mappingStatus: scoped.mappingStatus,
            datasetMeta: state.datasetMeta,
            reason:
              "Reporting period (Royalty Month) dates are not populated in your current records.",
          });
        }

        // ---- Monthly Report Calculation ----
        const reqMonthYear = parsedUrl.searchParams.get("monthYear") || "ALL";
        const monthsInYear =
          reqMonthYear !== "ALL"
            ? months.filter((m) => m.year === reqMonthYear)
            : months;
        const candidateMonths = monthsInYear.length > 0 ? monthsInYear : months;
        const reqPeriod = parsedUrl.searchParams.get("period") || "";
        const selectedMonth =
          candidateMonths.find((m) => m.periodKey === reqPeriod || m.raw === reqPeriod) ||
          candidateMonths[candidateMonths.length - 1] ||
          null;

        let monthly = null;
        if (selectedMonth) {
          const monthRows = authorizedRows.filter((r) =>
            matchesReportingMonth(r.royaltyMonth, selectedMonth.periodKey)
          );
          const monthAnalytics = computeAnalytics(monthRows);

          const fullIdx = months.findIndex((m) => m.periodKey === selectedMonth.periodKey);
          const prevMonthObj = fullIdx > 0 ? months[fullIdx - 1] : null;
          let comparison = null;
          if (prevMonthObj) {
            const prevRows = authorizedRows.filter((r) =>
              matchesReportingMonth(r.royaltyMonth, prevMonthObj.periodKey)
            );
            const prevAnalytics = computeAnalytics(prevRows);
            const delta = computePeriodComparison(
              monthAnalytics.totalRoyaltyScaled,
              prevAnalytics.totalRoyaltyScaled,
              monthAnalytics.totalStreams,
              prevAnalytics.totalStreams
            );
            comparison = {
              previousPeriodKey: prevMonthObj.periodKey,
              previousLabel: prevMonthObj.label,
              previousRoyaltyScaled: prevAnalytics.totalRoyaltyScaled.toString(),
              previousStreams: prevAnalytics.totalStreams,
              royaltyDiffScaled: delta.royaltyDiffScaled.toString(),
              royaltyChangePct: delta.royaltyChangePct,
              streamsDiff: delta.streamsDiff,
              streamsChangePct: delta.streamsChangePct,
            };
          }

          const allTrendAnalytics = computeAnalytics(
            reqMonthYear !== "ALL"
              ? authorizedRows.filter((r) => matchesReportingYear(r.royaltyMonth, reqMonthYear))
              : authorizedRows
          );

          monthly = {
            filterYear: reqMonthYear,
            selectedPeriod: selectedMonth,
            analytics: serializeAnalytics(monthAnalytics),
            comparison,
            trend: allTrendAnalytics.byRoyaltyMonth.map((m) => ({
              ...m,
              royaltyScaled: m.royaltyScaled.toString(),
            })),
          };
        }

        // ---- Yearly Report Calculation ----
        const reqYear = parsedUrl.searchParams.get("year") || "";
        const selectedYear = years.includes(reqYear)
          ? reqYear
          : years[years.length - 1] || null;

        let yearly = null;
        if (selectedYear) {
          const yearRows = authorizedRows.filter((r) =>
            matchesReportingYear(r.royaltyMonth, selectedYear)
          );
          const yearAnalytics = computeAnalytics(yearRows);

          const yIdx = years.indexOf(selectedYear);
          const prevYear = yIdx > 0 ? years[yIdx - 1] : null;
          let comparison = null;
          if (prevYear) {
            const prevYearRows = authorizedRows.filter((r) =>
              matchesReportingYear(r.royaltyMonth, prevYear)
            );
            const prevYearAnalytics = computeAnalytics(prevYearRows);
            const delta = computePeriodComparison(
              yearAnalytics.totalRoyaltyScaled,
              prevYearAnalytics.totalRoyaltyScaled,
              yearAnalytics.totalStreams,
              prevYearAnalytics.totalStreams
            );
            comparison = {
              previousYear: prevYear,
              previousRoyaltyScaled: prevYearAnalytics.totalRoyaltyScaled.toString(),
              previousStreams: prevYearAnalytics.totalStreams,
              royaltyDiffScaled: delta.royaltyDiffScaled.toString(),
              royaltyChangePct: delta.royaltyChangePct,
              streamsDiff: delta.streamsDiff,
              streamsChangePct: delta.streamsChangePct,
            };
          }

          const byMonthNum = new Map();
          for (const m of yearAnalytics.byRoyaltyMonth) {
            if (m.monthNum >= 1 && m.monthNum <= 12) {
              byMonthNum.set(m.monthNum, m);
            }
          }
          const calendarMonths = Array.from({ length: 12 }, (_, idx) => {
            const num = idx + 1;
            const mm = String(num).padStart(2, "0");
            const existing = byMonthNum.get(num);
            return {
              monthNum: num,
              periodKey: `${selectedYear}-${mm}`,
              monthShort: MONTH_SHORT_NAMES[idx],
              label: `${MONTH_FULL_NAMES[idx]} ${selectedYear}`,
              count: existing ? existing.count : 0,
              streams: existing ? existing.streams : 0,
              royaltyScaled: existing ? existing.royaltyScaled.toString() : "0",
              royaltyNum: existing ? existing.royaltyNum : 0,
            };
          });

          yearly = {
            selectedYear,
            analytics: serializeAnalytics(yearAnalytics),
            comparison,
            calendarMonths,
          };
        }

        return sendJson(res, 200, {
          hasReportingPeriod: true,
          availableYears: years,
          availableMonths: months,
          monthly,
          yearly,
          mappingStatus: scoped.mappingStatus,
          datasetMeta: state.datasetMeta,
        });
      }

      // GET /api/royalty/export/csv
      if (method === "GET" && pathname === "/api/royalty/export/csv") {
        const auth = requireAuth();
        if (!auth) return;
        const filters = parseQueryFilters(parsedUrl.searchParams);
        const scoped = checkAndGetScopedRows(auth.user, filters);
        if (!scoped) return;

        const csv = serializeCsv(
          METADATA_HEADERS,
          scoped.filteredRows.map(recordToSourceObject)
        );
        const demoPrefix = state.datasetMeta?.isDemo ? "TKD_DEMO_" : "TKD_";
        const filename =
          filters.dspPlatform && filters.dspPlatform !== "ALL"
            ? `${demoPrefix}Platform_Report_${filters.dspPlatform.replace(/[^A-Za-z0-9_-]+/g, "_")}.csv`
            : filters.royaltyMonth && filters.royaltyMonth !== "ALL"
            ? `${demoPrefix}Monthly_Report_${filters.royaltyMonth}.csv`
            : filters.royaltyYear && filters.royaltyYear !== "ALL"
            ? `${demoPrefix}Yearly_Report_${filters.royaltyYear}.csv`
            : state.datasetMeta?.isDemo
            ? "TKD_DEMO_Royalty_Transactions.csv"
            : "TKD_Royalty_Transactions.csv";
        res.statusCode = 200;
        res.setHeader("Content-Type", "text/csv; charset=utf-8");
        res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
        res.end(csv);
        return;
      }

      // GET /api/royalty/export/workbook-data
      if (method === "GET" && pathname === "/api/royalty/export/workbook-data") {
        const auth = requireAuth();
        if (!auth) return;
        const filters = parseQueryFilters(parsedUrl.searchParams);
        const scoped = checkAndGetScopedRows(auth.user, filters);
        if (!scoped) return;

        const hasPaging =
          parsedUrl.searchParams.has("limit") || parsedUrl.searchParams.has("offset");
        const offset = Math.max(0, Number(parsedUrl.searchParams.get("offset") || 0));
        const limit = hasPaging
          ? Math.min(2500, Math.max(1, Number(parsedUrl.searchParams.get("limit") || 2000)))
          : scoped.filteredRows.length;

        const slice = hasPaging
          ? scoped.filteredRows.slice(offset, offset + limit)
          : scoped.filteredRows;
        const includeAnalytics = !hasPaging || offset === 0;

        return sendJson(res, 200, {
          rows: slice.map(serializeRecord),
          totalRows: scoped.filteredRows.length,
          offset,
          limit,
          analytics: includeAnalytics
            ? serializeAnalytics(computeAnalytics(scoped.filteredRows))
            : undefined,
          datasetMeta: state.datasetMeta,
        });
      }

      // ================= ADMIN ROUTES =================

      // GET /api/admin/users
      if (method === "GET" && pathname === "/api/admin/users") {
        const auth = requireAdmin();
        if (!auth) return;
        const mappingSummary = store.computeUserIdMappingSummary();
        return sendJson(res, 200, {
          users: state.users.map(sanitizeUser),
          mappingSummary,
          accessRequests: state.accessRequests,
          auditLogs: state.auditLogs.slice(0, 60),
          datasetMeta: state.datasetMeta,
        });
      }

      // POST /api/admin/users
      if (method === "POST" && pathname === "/api/admin/users") {
        const auth = requireAdmin();
        if (!auth) return;
        const body = await readJsonBody(req);
        const email = String(body.email || "").trim().toLowerCase();
        const displayName = String(body.displayName || "").trim();
        const mobile = String(body.mobile || "").trim();
        const password = String(body.password || "");
        const role = body.role === "ADMIN" ? "ADMIN" : "USER";
        const status = body.status === "DEACTIVATED" ? "DEACTIVATED" : "ACTIVE";
        const mappedUserIds = Array.isArray(body.mappedUserIds)
          ? [...new Set(body.mappedUserIds.map((x) => String(x).trim()).filter(Boolean))]
          : [];
        const allowSharedMapping = Boolean(body.allowSharedMapping);

        if (!email || !displayName) {
          return sendJson(res, 400, {
            error: "Email and displayName are required.",
          });
        }
        if (state.users.some((u) => u.email.toLowerCase() === email)) {
          return sendJson(res, 409, {
            error: `An account with email "${email}" already exists.`,
          });
        }

        if (mappedUserIds.length > 0 && !allowSharedMapping) {
          const conflicts = findMappingConflicts(state.users, mappedUserIds);
          if (conflicts.length > 0) {
            return sendJson(res, 409, {
              error: `Metadata User ID "${conflicts[0].metadataUserId}" is already assigned to ${conflicts[0].existingEmail}. Confirm shared mapping or unmap the existing account first.`,
              conflicts,
            });
          }
        }

        let passwordHash;
        try {
          passwordHash = hashPassword(password);
        } catch (err) {
          return sendJson(res, 400, { error: err.message });
        }

        const now = new Date().toISOString();
        const newUser = {
          id: `usr-${crypto.randomUUID().slice(0, 8)}`,
          email,
          mobile,
          displayName,
          role,
          status,
          accountType: "DEV_TEST_ACCOUNT",
          isDevAccount: true,
          mappedUserIds,
          notes: String(body.notes || "Created by Admin in development/test workspace."),
          passwordHash,
          createdAt: now,
          updatedAt: now,
        };
        state.users.push(newUser);
        store.addAuditLog(
          auth.user,
          "CREATE_USER",
          email,
          `Role=${role}, Mapped=[${mappedUserIds.join(", ")}]`
        );
        await store.persist({ includeDataset: false });
        return sendJson(res, 201, { user: sanitizeUser(newUser) });
      }

      // PATCH /api/admin/users/:id
      if (method === "PATCH" && pathname.startsWith("/api/admin/users/")) {
        const auth = requireAdmin();
        if (!auth) return;
        const targetId = decodeURIComponent(pathname.slice("/api/admin/users/".length));
        const target = state.users.find((u) => u.id === targetId);
        if (!target) {
          return sendJson(res, 404, { error: "User account not found." });
        }

        const body = await readJsonBody(req);
        const nextRole =
          body.role === "ADMIN" || body.role === "USER" ? body.role : target.role;
        const nextStatus =
          body.status === "ACTIVE" || body.status === "DEACTIVATED"
            ? body.status
            : target.status;

        const remainingActiveAdmins = state.users.filter(
          (u) =>
            u.id !== target.id && u.role === "ADMIN" && u.status === "ACTIVE"
        ).length;
        if (
          target.role === "ADMIN" &&
          (nextRole !== "ADMIN" || nextStatus !== "ACTIVE") &&
          remainingActiveAdmins === 0
        ) {
          return sendJson(res, 400, {
            error: "Cannot demote or deactivate the last active Administrator.",
          });
        }

        if (Array.isArray(body.mappedUserIds)) {
          const cleanMapped = [
            ...new Set(body.mappedUserIds.map((x) => String(x).trim()).filter(Boolean)),
          ];
          if (!body.allowSharedMapping) {
            const conflicts = findMappingConflicts(state.users, cleanMapped, target.id);
            if (conflicts.length > 0) {
              return sendJson(res, 409, {
                error: `Metadata User ID "${conflicts[0].metadataUserId}" is already assigned to ${conflicts[0].existingEmail}.`,
                conflicts,
              });
            }
          }
          target.mappedUserIds = cleanMapped;
        }

        if (typeof body.displayName === "string" && body.displayName.trim()) {
          target.displayName = body.displayName.trim();
        }
        if (typeof body.mobile === "string") {
          target.mobile = body.mobile.trim();
        }
        if (typeof body.password === "string" && body.password.trim()) {
          try {
            target.passwordHash = hashPassword(body.password.trim());
          } catch (err) {
            return sendJson(res, 400, { error: err.message });
          }
        }
        target.role = nextRole;
        target.status = nextStatus;
        target.updatedAt = new Date().toISOString();

        store.addAuditLog(
          auth.user,
          "UPDATE_USER",
          target.email,
          `Role=${target.role}, Status=${target.status}, Mapped=[${target.mappedUserIds.join(", ")}]`
        );
        await store.persist({ includeDataset: false });
        return sendJson(res, 200, { user: sanitizeUser(target) });
      }

      // GET /api/admin/users/:id/analytics
      if (
        method === "GET" &&
        pathname.startsWith("/api/admin/users/") &&
        pathname.endsWith("/analytics")
      ) {
        const auth = requireAdmin();
        if (!auth) return;
        const inner = pathname.slice(
          "/api/admin/users/".length,
          pathname.length - "/analytics".length
        );
        const targetId = decodeURIComponent(inner);
        const target = state.users.find((u) => u.id === targetId);
        if (!target) {
          return sendJson(res, 404, { error: "User not found." });
        }
        const scopedRows = store.getAuthorizedRows(target);
        const analytics = computeAnalytics(scopedRows);
        return sendJson(res, 200, {
          user: sanitizeUser(target),
          analytics: serializeAnalytics(analytics),
          recordCount: scopedRows.length,
        });
      }

      // POST /api/admin/access-requests/:id/resolve
      if (
        method === "POST" &&
        pathname.startsWith("/api/admin/access-requests/") &&
        pathname.endsWith("/resolve")
      ) {
        const auth = requireAdmin();
        if (!auth) return;
        const reqId = decodeURIComponent(
          pathname.slice(
            "/api/admin/access-requests/".length,
            pathname.length - "/resolve".length
          )
        );
        const reqItem = state.accessRequests.find((r) => r.id === reqId);
        if (!reqItem) {
          return sendJson(res, 404, { error: "Access request not found." });
        }
        const body = await readJsonBody(req);
        const decision = body.decision === "APPROVE" ? "APPROVED" : "REJECTED";
        reqItem.status = decision;
        reqItem.reviewedAt = new Date().toISOString();
        reqItem.reviewedBy = auth.user.email;

        let createdUser = null;
        if (decision === "APPROVED") {
          const exists = state.users.find(
            (u) => u.email.toLowerCase() === reqItem.email.toLowerCase()
          );
          if (!exists) {
            const cleanMapped = Array.isArray(body.mappedUserIds)
              ? body.mappedUserIds.map((x) => String(x).trim()).filter(Boolean)
              : [];
            const now = new Date().toISOString();
            const pw = String(body.password || "UserDemo#2026");
            createdUser = {
              id: `usr-${crypto.randomUUID().slice(0, 8)}`,
              email: reqItem.email.toLowerCase(),
              mobile: reqItem.mobile || "",
              displayName: reqItem.name,
              role: "USER",
              status: "ACTIVE",
              accountType: "DEV_TEST_ACCOUNT",
              isDevAccount: true,
              mappedUserIds: cleanMapped,
              notes: `Approved from access request ${reqItem.id}.`,
              passwordHash: hashPassword(pw),
              createdAt: now,
              updatedAt: now,
            };
            state.users.push(createdUser);
          }
        }
        store.addAuditLog(
          auth.user,
          `ACCESS_REQUEST_${decision}`,
          reqItem.email,
          `Req=${reqItem.id}`
        );
        await store.persist({ includeDataset: false });
        return sendJson(res, 200, {
          request: reqItem,
          createdUser: sanitizeUser(createdUser),
        });
      }

      // POST /api/admin/dataset/preview
      if (method === "POST" && pathname === "/api/admin/dataset/preview") {
        const auth = requireAdmin();
        if (!auth) return;
        const body = await readJsonBody(req);
        const fileMock = makeUploadedFileMock(body);
        if (!fileMock) {
          return sendJson(res, 400, { error: "Uploaded file content is missing." });
        }
        const importMode = body.importMode === "append" ? "append" : "replace";
        const targetClass =
          body.dataClassification === "production"
            ? "production"
            : body.dataClassification === "synthetic"
            ? "synthetic"
            : "demo";

        if (
          importMode === "append" &&
          state.records.length > 0 &&
          state.datasetMeta?.dataClassification !== targetClass
        ) {
          return sendJson(res, 400, {
            error: `Cannot append ${targetClass} records onto active ${state.datasetMeta?.dataClassification} dataset. Switch to Replace mode to prevent mixing demo, synthetic, and production data.`,
          });
        }

        const existingForCheck = importMode === "append" ? state.records : [];
        const parsed = await parseAndValidateFile(fileMock, existingForCheck, importMode);
        return sendJson(res, 200, {
          fileName: parsed.fileName,
          fileType: parsed.fileType,
          importMode: parsed.importMode,
          dataClassification: targetClass,
          headerOrderExact: parsed.headerOrderExact,
          legacyMapped: parsed.legacyMapped,
          totalRecords: parsed.totalRecords,
          validCount: parsed.validCount,
          invalidCount: parsed.invalidCount,
          duplicateCount: parsed.duplicateCount,
          upcScientificCount: parsed.upcScientificCount,
          upcEmptyCount: parsed.upcEmptyCount,
          emptyColumns: parsed.emptyColumns,
          validSample: parsed.validRecords.slice(0, 25).map(serializeRecord),
          invalidRows: parsed.invalidRows.slice(0, 200),
          duplicateRows: parsed.duplicateRows.slice(0, 200),
          rejectedCsv:
            parsed.rejectedRows.length > 0 ? exportRejectedRowsCsv(parsed, { returnText: true }) : "",
          rejectedCount: parsed.rejectedRows.length,
        });
      }

      // POST /api/admin/dataset/import
      if (method === "POST" && pathname === "/api/admin/dataset/import") {
        const auth = requireAdmin();
        if (!auth) return;
        const body = await readJsonBody(req);
        const fileMock = makeUploadedFileMock(body);
        if (!fileMock) {
          return sendJson(res, 400, { error: "Uploaded file content is missing." });
        }
        const importMode = body.importMode === "append" ? "append" : "replace";
        const targetClass =
          body.dataClassification === "production"
            ? "production"
            : body.dataClassification === "synthetic"
            ? "synthetic"
            : "demo";

        if (
          importMode === "append" &&
          state.records.length > 0 &&
          state.datasetMeta?.dataClassification !== targetClass
        ) {
          return sendJson(res, 400, {
            error: `Blocked: Cannot mix ${targetClass} records with active ${state.datasetMeta?.dataClassification} records. Use Replace mode instead.`,
          });
        }

        const existingForCheck = importMode === "append" ? state.records : [];
        const parsed = await parseAndValidateFile(fileMock, existingForCheck, importMode);
        if (parsed.validCount === 0) {
          return sendJson(res, 400, {
            error:
              "No valid non-duplicate records found in uploaded file; dataset unchanged.",
            invalidCount: parsed.invalidCount,
            duplicateCount: parsed.duplicateCount,
          });
        }

        const nextRecords =
          importMode === "append"
            ? [...parsed.validRecords, ...state.records]
            : parsed.validRecords;

        const now = new Date().toISOString();
        const isProdData = targetClass === "production";
        const isSyntheticData = targetClass === "synthetic";
        state.records = nextRecords;
        state.datasetMeta = {
          sourceType: isProdData
            ? "production-imported"
            : isSyntheticData
            ? "synthetic-test"
            : "demo-imported",
          dataClassification: targetClass,
          isDemo: !isProdData,
          isSynthetic: isSyntheticData,
          label: isProdData
            ? "Production Royalty Dataset (Replaced Test Data)"
            : isSyntheticData
            ? "Synthetic Test Dataset (Imported — SYNTHETIC TEST DATA)"
            : "Imported Demo/Test Metadata Dataset",
          fileName: parsed.fileName,
          importedAt: now,
          summary: {
            totalRecords: parsed.totalRecords,
            validCount: parsed.validCount,
            invalidCount: parsed.invalidCount,
            duplicateCount: parsed.duplicateCount,
          },
        };
        state.importHistory.unshift({
          name: parsed.fileName,
          added: parsed.validCount,
          invalid: parsed.invalidCount,
          duplicates: parsed.duplicateCount,
          mode: importMode,
          classification: targetClass,
          when: now,
          result:
            parsed.invalidCount > 0 || parsed.duplicateCount > 0
              ? "Imported (Partial)"
              : "Validated",
          actor: auth.user.email,
        });
        store.addAuditLog(
          auth.user,
          "IMPORT_DATASET",
          parsed.fileName,
          `Classification=${targetClass}, Mode=${importMode}, Added=${parsed.validCount}, Total=${nextRecords.length}`
        );
        await store.persist({ includeDataset: true });

        return sendJson(res, 200, {
          ok: true,
          datasetMeta: state.datasetMeta,
          importedCount: parsed.validCount,
          totalRecords: state.records.length,
        });
      }

      // POST /api/admin/dataset/restore-demo
      if (method === "POST" && pathname === "/api/admin/dataset/restore-demo") {
        const auth = requireAdmin();
        if (!auth) return;
        const demo = await store.parseDemoCsvRecords();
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
          result: "Restored 8,460 Demo Records",
          actor: auth.user.email,
        });
        store.addAuditLog(
          auth.user,
          "RESTORE_DEMO_DATASET",
          "Metadata-Format.csv",
          `Restored ${demo.records.length} demo records`
        );
        await store.persist({ includeDataset: true });
        return sendJson(res, 200, {
          ok: true,
          datasetMeta: state.datasetMeta,
          totalRecords: state.records.length,
        });
      }

      // POST /api/admin/dataset/switch-source (explicitly switch between Original Demo CSV & Synthetic Test CSV)
      if (method === "POST" && pathname === "/api/admin/dataset/switch-source") {
        const auth = requireAdmin();
        if (!auth) return;
        const body = await readJsonBody(req);
        const targetSource = body.source === "synthetic" ? "synthetic" : "demo";
        const confirmReplaceProduction = Boolean(body.confirmReplaceProduction);

        if (
          state.datasetMeta?.dataClassification === "production" &&
          !confirmReplaceProduction
        ) {
          return sendJson(res, 409, {
            error:
              "Production dataset is currently active. Loading demo or synthetic test data is blocked unless explicitly confirmed so production records are never replaced silently.",
          });
        }

        const loaded =
          targetSource === "synthetic"
            ? await store.parseSyntheticCsvRecords()
            : await store.parseDemoCsvRecords();

        state.records = loaded.records;
        state.datasetMeta = loaded.datasetMeta;
        if (targetSource === "synthetic") {
          store.ensureSyntheticUsersPresent();
        }
        state.importHistory.unshift({
          name: loaded.datasetMeta.fileName,
          added: loaded.records.length,
          invalid: loaded.datasetMeta.summary.invalidCount,
          duplicates: loaded.datasetMeta.summary.duplicateCount,
          mode: "replace",
          classification: loaded.datasetMeta.dataClassification,
          when: loaded.datasetMeta.importedAt,
          result:
            targetSource === "synthetic"
              ? `Loaded ${loaded.records.length} Synthetic Test Records`
              : `Restored ${loaded.records.length} Original Demo Records`,
          actor: auth.user.email,
        });
        store.addAuditLog(
          auth.user,
          targetSource === "synthetic"
            ? "SWITCH_SOURCE_SYNTHETIC"
            : "SWITCH_SOURCE_DEMO",
          loaded.datasetMeta.fileName,
          `Records=${loaded.records.length}`
        );
        await store.persist({ includeDataset: true });
        return sendJson(res, 200, {
          ok: true,
          datasetMeta: state.datasetMeta,
          totalRecords: state.records.length,
        });
      }

      return sendJson(res, 404, { error: `Unknown API route: ${method} ${pathname}` });
    } catch (err) {
      return sendJson(res, 500, { error: err?.message || "Internal server error" });
    }
  };
}
