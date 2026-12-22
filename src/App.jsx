import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowDownToLine,
  BarChart3,
  Bell,
  CalendarDays,
  CircleHelp,
  Database,
  Disc3,
  Download,
  FileSpreadsheet,
  FileText,
  Globe2,
  LayoutDashboard,
  LogOut,
  Menu,
  Music2,
  Radio,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Tag,
  UploadCloud,
  Users,
  Wallet,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { getCountryDisplayName } from "./schema/metadataSchema";
import { computeAnalytics, formatCommaSeparatedNames } from "./utils/analytics";
import {
  commitDatasetOnServer,
  fetchExportWorkbookData,
  fetchRoyaltySummary,
  fetchRoyaltyTransactions,
  fetchSession,
  getCsvExportDownloadUrl,
  logoutSession,
  restoreDemoDatasetOnServer,
  switchDatasetSourceOnServer,
} from "./utils/apiClient";
import { formatCount, formatScaledDecimal } from "./utils/decimal";
import {
  exportRoyaltyPdf,
  exportWorkbookXlsx,
} from "./utils/exports";
import {
  OverviewCharts,
  RoyaltyAnalyticsView,
} from "./components/AnalyticsSection";
import AdminUsersPanel from "./components/AdminUsersPanel";
import BreakdownTable from "./components/BreakdownTable";
import FilterActionButtons, {
  areFiltersEqual,
  hasActiveFilters,
  validateFilterDraft,
} from "./components/FilterActionButtons";
import ImportWorkflow from "./components/ImportWorkflow";
import LoginPortal from "./components/LoginPortal";
import TransactionTable from "./components/TransactionTable";
import UserPortal from "./components/user/UserPortal";

const EMPTY_ANALYTICS = computeAnalytics([]);
const EMPTY_FILTER_OPTIONS = {
  countries: [],
  labels: [],
  userIds: [],
  productTypes: [],
  songs: [],
  artists: [],
  isrcs: [],
  albums: [],
  platforms: [],
  months: [],
  years: [],
  periodMonths: [],
};

const DEFAULT_ADMIN_FILTERS = {
  label: "ALL",
  userId: "ALL",
  productType: "ALL",
  song: "ALL",
  artist: "ALL",
  isrc: "ALL",
  royaltyMonth: "ALL",
  q: "",
};

const ADMIN_NAV = [
  { label: "Dashboard", icon: LayoutDashboard },
  { label: "Royalty Analytics", icon: Activity },
  { label: "Country Breakdown", icon: Globe2 },
  { label: "Transactions", icon: Wallet },
  { label: "Reports & Exports", icon: FileSpreadsheet },
  { label: "User Management", icon: Users },
  { label: "Import History", icon: CalendarDays },
];

const USER_NAV = [
  { label: "Dashboard", icon: LayoutDashboard },
  { label: "My Royalties", icon: Wallet },
  { label: "Monthly Reports", icon: CalendarDays },
  { label: "Yearly Reports", icon: BarChart3 },
  { label: "Songs & Albums", icon: Music2 },
  { label: "Countries", icon: Globe2 },
  { label: "Platforms", icon: Radio },
  { label: "Downloads / Reports", icon: Download },
];

function App() {
  const [sessionLoading, setSessionLoading] = useState(true);
  const [sessionInfo, setSessionInfo] = useState(null);
  const [currentUser, setCurrentUser] = useState(null);

  const [datasetInfo, setDatasetInfo] = useState({
    sourceType: "loading",
    dataClassification: "synthetic",
    isDemo: true,
    isSynthetic: true,
    label: "Loading Active Dataset...",
    fileName: "TKD_Synthetic_Test_Metadata.csv",
    importedAt: null,
  });
  const [analytics, setAnalytics] = useState(EMPTY_ANALYTICS);
  const [filterOptions, setFilterOptions] = useState(EMPTY_FILTER_OPTIONS);
  const [matchedCount, setMatchedCount] = useState(0);
  const [authorizedCount, setAuthorizedCount] = useState(0);
  const [mappingStatus, setMappingStatus] = useState("ADMIN_ALL_RECORDS");
  const [importHistory, setImportHistory] = useState([]);

  // Server-paginated transaction slice
  const [txRows, setTxRows] = useState([]);
  const [txPage, setTxPage] = useState(1);
  const [txPageSize, setTxPageSize] = useState(15);
  const [txTotalPages, setTxTotalPages] = useState(1);
  const [txSortKey, setTxSortKey] = useState("royalty");
  const [txSortDir, setTxSortDir] = useState("desc");

  const [dataError, setDataError] = useState("");
  const [storageMode, setStorageMode] = useState("local-file");
  const [exportBusy, setExportBusy] = useState(false);

  const [page, setPage] = useState("Dashboard");
  const [mobileOpen, setMobileOpen] = useState(false);

  // Draft vs Applied filters scoped server-side (Country dropdown intentionally removed from general panels)
  const [draftFilters, setDraftFilters] = useState(() => ({ ...DEFAULT_ADMIN_FILTERS }));
  const [appliedFilters, setAppliedFilters] = useState(() => ({ ...DEFAULT_ADMIN_FILTERS }));
  const [filterBusy, setFilterBusy] = useState(false);
  const [filterError, setFilterError] = useState("");

  const isAdmin = currentUser?.role === "ADMIN";
  const nav = isAdmin ? ADMIN_NAV : USER_NAV;

  const hasPendingFilterChanges = useMemo(
    () => !areFiltersEqual(draftFilters, appliedFilters),
    [draftFilters, appliedFilters]
  );

  const canClearAdminFilters = useMemo(
    () =>
      hasActiveFilters(draftFilters, DEFAULT_ADMIN_FILTERS) ||
      hasActiveFilters(appliedFilters, DEFAULT_ADMIN_FILTERS),
    [draftFilters, appliedFilters]
  );

  const updateDraftFilter = (key, value) => {
    setFilterError("");
    setDraftFilters((prev) => ({ ...prev, [key]: value }));
  };

  const handleApplyFilters = (e) => {
    if (e?.preventDefault) e.preventDefault();
    const check = validateFilterDraft(draftFilters);
    if (!check.valid) {
      setFilterError(check.error);
      return;
    }
    setFilterError("");
    if (areFiltersEqual(check.filters, appliedFilters)) return;
    setDraftFilters(check.filters);
    setAppliedFilters(check.filters);
    setTxPage(1);
  };

  const resetFilters = useCallback(() => {
    setFilterError("");
    setDraftFilters({ ...DEFAULT_ADMIN_FILTERS });
    setAppliedFilters({ ...DEFAULT_ADMIN_FILTERS });
    setTxPage(1);
  }, []);

  const refreshSession = useCallback(async () => {
    setSessionLoading(true);
    try {
      const s = await fetchSession();
      setSessionInfo(s);
      setDataError("");
      setCurrentUser(s.authenticated ? s.user : null);
      if (s.datasetMeta) setDatasetInfo(s.datasetMeta);
      if (s.storageMode) setStorageMode(s.storageMode);
    } catch (err) {
      setDataError(err.message || "Unable to connect to backend API.");
    } finally {
      setSessionLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  const loadSummaryAndTransactions = useCallback(async () => {
    if (!currentUser || currentUser.role !== "ADMIN") return;
    setFilterBusy(true);
    setDataError("");
    try {
      const [sumRes, txRes] = await Promise.all([
        fetchRoyaltySummary(appliedFilters),
        fetchRoyaltyTransactions(appliedFilters, {
          sortKey: txSortKey,
          sortDir: txSortDir,
          page: txPage,
          pageSize: txPageSize,
        }),
      ]);
      setAnalytics(sumRes.analytics || EMPTY_ANALYTICS);
      setFilterOptions(sumRes.filterOptions || EMPTY_FILTER_OPTIONS);
      setMatchedCount(sumRes.matchedCount || 0);
      setAuthorizedCount(sumRes.authorizedCount || 0);
      setMappingStatus(sumRes.mappingStatus || "ADMIN_ALL_RECORDS");
      if (sumRes.datasetMeta) setDatasetInfo(sumRes.datasetMeta);
      if (Array.isArray(sumRes.importHistory)) {
        setImportHistory(sumRes.importHistory);
      }

      setTxRows(txRes.rows || []);
      setTxTotalPages(txRes.totalPages || 1);
      if (txRes.page && txRes.page !== txPage) {
        setTxPage(txRes.page);
      }
    } catch (err) {
      if (err.status === 401) {
        setCurrentUser(null);
        return;
      }
      setDataError(err.message || "Failed to load authorized royalty data.");
    } finally {
      setFilterBusy(false);
    }
  }, [currentUser, appliedFilters, txSortKey, txSortDir, txPage, txPageSize]);

  useEffect(() => {
    loadSummaryAndTransactions();
  }, [loadSummaryAndTransactions]);

  const handleNavigate = (nextPage) => {
    setPage(nextPage);
    if (nextPage === "Transactions" && txPageSize === 15) {
      setTxPageSize(50);
      setTxPage(1);
    } else if (nextPage === "Dashboard" && txPageSize === 50) {
      setTxPageSize(15);
      setTxPage(1);
    }
    setMobileOpen(false);
  };

  const handleUserUnauthorized = useCallback(() => {
    setCurrentUser(null);
  }, []);

  const handleUserAccountMetaChange = useCallback(
    ({ authorizedCount: cnt, mappingStatus: ms }) => {
      setAuthorizedCount(cnt);
      setMappingStatus(ms);
    },
    []
  );

  const handleAuthenticated = async (user) => {
    resetFilters();
    setPage("Dashboard");
    setCurrentUser(user);
    await refreshSession();
  };

  const handleLogout = async () => {
    try {
      await logoutSession();
    } finally {
      setPage("Dashboard");
      setCurrentUser(null);
      setAnalytics(EMPTY_ANALYTICS);
      setTxRows([]);
      setMatchedCount(0);
      setAuthorizedCount(0);
      resetFilters();
      await refreshSession();
    }
  };

  const handleCommitImport = async (filePayload, importMode, dataClassification) => {
    const res = await commitDatasetOnServer(filePayload, importMode, dataClassification);
    resetFilters();
    await refreshSession();
    await loadSummaryAndTransactions();
    return res;
  };

  const handleRestoreDemo = async () => {
    setDataError("");
    try {
      await restoreDemoDatasetOnServer();
      resetFilters();
      await refreshSession();
      await loadSummaryAndTransactions();
    } catch (err) {
      setDataError(err.message || "Failed to restore demo CSV.");
    }
  };

  const handleSwitchSource = async (source) => {
    setDataError("");
    const isProdActive = datasetInfo?.dataClassification === "production";
    if (isProdActive) {
      const ok = window.confirm(
        `Production dataset (${datasetInfo?.fileName}) is currently active. Are you sure you want to replace it in this workspace with ${
          source === "synthetic" ? "Synthetic Test Data" : "Original Demo CSV"
        }?`
      );
      if (!ok) return;
    }
    try {
      await switchDatasetSourceOnServer(source, isProdActive);
      resetFilters();
      await refreshSession();
      await loadSummaryAndTransactions();
    } catch (err) {
      setDataError(err.message || "Failed to switch data source.");
    }
  };

  const activeFilterCount =
    (appliedFilters.label !== "ALL" ? 1 : 0) +
    (appliedFilters.userId !== "ALL" ? 1 : 0) +
    (appliedFilters.productType !== "ALL" ? 1 : 0) +
    (appliedFilters.song !== "ALL" ? 1 : 0) +
    (appliedFilters.artist !== "ALL" ? 1 : 0) +
    (appliedFilters.isrc !== "ALL" ? 1 : 0) +
    (appliedFilters.royaltyMonth !== "ALL" ? 1 : 0) +
    (appliedFilters.q.trim() ? 1 : 0);

  const filterSummary = useMemo(() => {
    const parts = [];
    if (!isAdmin && currentUser?.mappedUserIds?.length) {
      parts.push(`Account Scope=${currentUser.mappedUserIds.join(", ")}`);
    }
    if (appliedFilters.label !== "ALL") parts.push(`Label=${appliedFilters.label}`);
    if (appliedFilters.userId !== "ALL") parts.push(`User ID=${appliedFilters.userId}`);
    if (appliedFilters.productType !== "ALL") parts.push(`Product Type=${appliedFilters.productType}`);
    if (appliedFilters.song !== "ALL") parts.push(`Song=${appliedFilters.song}`);
    if (appliedFilters.artist !== "ALL") parts.push(`Artist=${appliedFilters.artist}`);
    if (appliedFilters.isrc !== "ALL") parts.push(`ISRC=${appliedFilters.isrc}`);
    if (appliedFilters.royaltyMonth !== "ALL") {
      parts.push(`Royalty Month=${appliedFilters.royaltyMonth}`);
    }
    if (appliedFilters.q.trim()) parts.push(`Search="${appliedFilters.q.trim()}"`);
    return parts.join(" | ");
  }, [isAdmin, currentUser, appliedFilters]);

  const handleExportExcel = async () => {
    setExportBusy(true);
    setDataError("");
    try {
      const wbData = await fetchExportWorkbookData(appliedFilters);
      exportWorkbookXlsx({
        rows: wbData.rows,
        analytics: wbData.analytics,
        datasetInfo: wbData.datasetMeta || datasetInfo,
        filterSummary,
      });
    } catch (err) {
      setDataError(err.message || "Excel export failed.");
    } finally {
      setExportBusy(false);
    }
  };

  const handleExportCsv = () => {
    const url = getCsvExportDownloadUrl(appliedFilters);
    const link = document.createElement("a");
    link.href = url;
    link.download = datasetInfo?.isDemo
      ? "TKD_DEMO_Royalty_Transactions.csv"
      : "TKD_Royalty_Transactions.csv";
    link.click();
  };

  const handleExportPdf = () =>
    exportRoyaltyPdf({ analytics, datasetInfo, filterSummary });

  const countryChartData = useMemo(
    () =>
      analytics.byCountry.slice(0, 15).map((c) => ({
        code: c.code,
        name: c.name,
        royalty: c.royaltyNum,
        royaltyScaled: c.royaltyScaled,
        streams: c.streams,
        count: c.count,
      })),
    [analytics]
  );

  if (sessionLoading) {
    return (
      <div className="auth-shell">
        <div className="auth-card">
          <div className="empty">Connecting to TKD Royalty Analytics server...</div>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <LoginPortal
        sessionInfo={sessionInfo}
        connectionError={dataError}
        onRetrySession={refreshSession}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileOpen ? "open" : ""}`}>
        <div className="brand">
          <div className="brand-mark">
            <Disc3 size={20} />
          </div>
          <div>
            <strong>TKD Royalty</strong>
            <span>{isAdmin ? "Admin Control Portal" : "Customer Royalty Portal"}</span>
          </div>
          <button
            type="button"
            className="mobile-close"
            onClick={() => setMobileOpen(false)}
          >
            ✕
          </button>
        </div>

        <div className="nav-section">
          {isAdmin ? "ADMINISTRATION" : "MY ROYALTY PORTAL"}
        </div>
        <nav className="nav">
          {nav.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                type="button"
                className={`nav-item ${page === item.label ? "active" : ""}`}
                onClick={() => handleNavigate(item.label)}
              >
                <Icon size={18} />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="help-box">
            <CircleHelp size={18} />
            <div>
              <b>{isAdmin ? "Admin Dataset Scope" : "Account Scope"}</b>
              <span>
                {isAdmin
                  ? `${formatCount(authorizedCount)} records (${
                      datasetInfo.isSynthetic
                        ? "Synthetic Test CSV"
                        : datasetInfo.isDemo
                        ? "Demo CSV"
                        : "Production CSV"
                    })`
                  : mappingStatus === "UNMAPPED_PENDING"
                  ? "Pending Admin User ID mapping"
                  : `${formatCount(authorizedCount)} authorized records`}
              </span>
            </div>
            <button
              type="button"
              onClick={() =>
                handleNavigate(isAdmin ? "User Management" : "Downloads / Reports")
              }
            >
              {isAdmin ? "Manage users & mappings" : "Go to Downloads"}
            </button>
          </div>
          {isAdmin && (
            <button
              type="button"
              className="nav-item"
              onClick={() => handleNavigate("Reports & Exports")}
            >
              <Settings size={18} />
              Import / Replace CSV
            </button>
          )}
          <button
            type="button"
            className="nav-item"
            onClick={handleLogout}
          >
            <LogOut size={18} />
            Sign out / Switch user
          </button>
        </div>
      </aside>

      {mobileOpen && (
        <div className="scrim" onClick={() => setMobileOpen(false)} />
      )}

      <main className="main">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="hamburger"
              aria-label="Open navigation"
              onClick={() => setMobileOpen(true)}
            >
              <Menu size={20} />
            </button>
            <div className="crumb">
              Pages <span>/</span> <b>{page}</b>
            </div>
          </div>
          <div className="top-actions">
            <span className={`role-pill ${isAdmin ? "admin" : "user"}`}>
              {currentUser.role}
            </span>
            {currentUser.isDevAccount && <span className="dev-tag">DEV TEST ACCOUNT</span>}
            {isAdmin ? (
              <button
                type="button"
                className="secondary-btn compact"
                onClick={() => handleNavigate("Reports & Exports")}
              >
                <UploadCloud size={14} /> Import / Replace CSV
              </button>
            ) : (
              <button
                type="button"
                className="secondary-btn compact"
                onClick={() => handleNavigate("Downloads / Reports")}
              >
                <Download size={14} /> Downloads
              </button>
            )}
            <button type="button" className="icon-btn" aria-label="Notifications">
              <Bell size={18} />
              {mappingStatus === "UNMAPPED_PENDING" && <i />}
            </button>
            <div className="avatar">
              {(currentUser.displayName || "TK").slice(0, 2).toUpperCase()}
            </div>
            <div className="profile">
              <b>{currentUser.displayName}</b>
              <span>
                {currentUser.email} ·{" "}
                {isAdmin
                  ? "All dataset records"
                  : currentUser.mappedUserIds?.length
                  ? `Mapped: ${currentUser.mappedUserIds.join(", ")}`
                  : "Unmapped (0 rows)"}
              </span>
            </div>
            <button
              type="button"
              className="secondary-btn compact"
              onClick={handleLogout}
              title="Sign out and switch Admin / User account"
            >
              <LogOut size={14} /> Switch
            </button>
          </div>
        </header>

        {!isAdmin ? (
          <UserPortal
            page={page}
            currentUser={currentUser}
            datasetInfo={datasetInfo}
            onNavigate={handleNavigate}
            onUnauthorized={handleUserUnauthorized}
            onAccountMetaChange={handleUserAccountMetaChange}
          />
        ) : (
        <div className="content">
          <div className="page-heading">
            <div>
              <div className="eyebrow">
                {datasetInfo?.isSynthetic
                  ? "TKD ROYALTY PORTAL · SYNTHETIC TEST DATA (NON-PRODUCTION)"
                  : datasetInfo?.isDemo
                  ? "TKD ROYALTY PORTAL · DEMO WORKING DATASET (NON-PRODUCTION)"
                  : "TKD ROYALTY PORTAL · PRODUCTION DATASET"}
              </div>
              <h1>{page}</h1>
              <p>
                {isAdmin
                  ? "Administrator dashboard across all royalty metadata records, user accounts, and CSV/Excel imports."
                  : "Customer analytics view strictly scoped on the backend to your assigned metadata User ID records."}
              </p>
            </div>
            <div className="heading-actions">
              {isAdmin && (
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => handleNavigate("User Management")}
                >
                  <Users size={16} /> User Management
                </button>
              )}
              <button
                type="button"
                className="primary-btn"
                onClick={handleExportExcel}
                disabled={matchedCount === 0 || exportBusy}
              >
                <Download size={16} /> {exportBusy ? "Preparing..." : "Export Excel"}
              </button>
            </div>
          </div>

          {datasetInfo?.isDemo && (
            <div className="demo-warning-strip" role="status">
              <AlertTriangle size={18} />
              <div>
                <b>
                  {datasetInfo?.isSynthetic
                    ? `SYNTHETIC TEST DATA ACTIVE (${formatCount(
                        datasetInfo?.summary?.validCount || 2520
                      )} RECORDS FROM ${datasetInfo?.fileName || "TKD_Synthetic_Test_Metadata.csv"}) — NON-PRODUCTION TESTING`
                    : `DEMO DATA ACTIVE (${formatCount(
                        datasetInfo?.summary?.validCount || 8460
                      )} RECORDS FROM Metadata-Format.csv) — NON-PRODUCTION TESTING`}
                </b>
                <span>
                  {" "}
                  {datasetInfo?.isSynthetic
                    ? "Synthetic users (SYN-USR-101..105) and 2,520 test records span 10 countries, 3 years × 12 months, and 7 platforms cleanly separated from original demo and production data."
                    : "This dataset and all dev test accounts are active for development and role verification. Demo User IDs are not real production customer account IDs. When real production data arrives, Admin can replace this dataset without rebuilding."}
                </span>
              </div>
            </div>
          )}

          {/* Active Dataset Banner */}
          <div className={`dataset-banner ${datasetInfo?.sourceType || "demo-working"}`}>
            <div className="dataset-banner-info">
              <Database size={18} />
              <div>
                <div className="dataset-title-row">
                  <span
                    className={`dataset-pill ${
                      datasetInfo?.isSynthetic
                        ? "synthetic-test"
                        : datasetInfo?.isDemo
                        ? "demo-working"
                        : "production-imported"
                    }`}
                  >
                    {datasetInfo?.isSynthetic
                      ? "SYNTHETIC TEST DATA"
                      : datasetInfo?.isDemo
                      ? "DEMO WORKING DATASET"
                      : "PRODUCTION DATASET ACTIVE"}
                  </span>
                  <b>{datasetInfo?.fileName || "Metadata-Format.csv"}</b>
                  <span className="dataset-count">
                    ({formatCount(authorizedCount)} authorized records for {currentUser.role}
                    {isAdmin ? "" : ` · scoped from backend`})
                  </span>
                </div>
                <small>
                  {isAdmin
                    ? datasetInfo?.isSynthetic
                      ? "Synthetic Test CSV is active with 5 synthetic user identities (SYN-USR-101..105) separated from Label metadata and preserved alongside original Demo CSV."
                      : datasetInfo?.isDemo
                      ? "All 8,460 rows of Metadata-Format.csv are loaded and active across all Admin analytics, tables, filters, and exports."
                      : `Production dataset imported ${
                          datasetInfo?.importedAt
                            ? new Date(datasetInfo.importedAt).toLocaleString()
                            : ""
                        }. Separated from demo and synthetic test data.`
                    : mappingStatus === "UNMAPPED_PENDING"
                    ? "Your dev test account does not yet have a mapped metadata User ID. Contact an Administrator to assign records."
                    : `Showing only royalty records matching your mapped metadata User ID(s): ${currentUser.mappedUserIds.join(
                        ", "
                      )}.`}
                </small>
              </div>
            </div>
            <div className="dataset-banner-actions">
              {isAdmin &&
                datasetInfo?.dataClassification !== "production" &&
                datasetInfo?.sourceType !== "synthetic-test" && (
                  <button
                    type="button"
                    className="secondary-btn compact"
                    onClick={() => handleSwitchSource("synthetic")}
                  >
                    Load Synthetic Test CSV
                  </button>
                )}
              {isAdmin && datasetInfo?.sourceType !== "demo-working" && (
                <button
                  type="button"
                  className="secondary-btn compact"
                  onClick={handleRestoreDemo}
                >
                  Restore 8,460 Demo CSV
                </button>
              )}
              {isAdmin && (
                <button
                  type="button"
                  className="secondary-btn compact"
                  onClick={() => handleNavigate("Reports & Exports")}
                >
                  <UploadCloud size={14} /> Replace / Import CSV
                </button>
              )}
            </div>
          </div>

          {!isAdmin && mappingStatus === "UNMAPPED_PENDING" && (
            <div className="vps-blocker-card" style={{ marginBottom: 14 }}>
              <div className="vps-blocker-head">
                <ShieldCheck size={18} />
                <div>
                  <b>Account Access Pending Administrator Mapping</b>
                  <span>
                    You are authenticated as <b>{currentUser.email}</b>, but no metadata User ID
                    is currently assigned to your account. For security, 0 records are exposed.
                  </span>
                </div>
              </div>
            </div>
          )}

          {(dataError || filterError) && (
            <div className="warning-banner" style={{ marginBottom: 14 }}>
              <AlertTriangle size={16} />
              <span>{filterError || dataError}</span>
            </div>
          )}

          {/* Global Filters Bar (Country dropdown intentionally omitted from general panels; requires clicking GO) */}
          {page !== "User Management" && page !== "Import History" && (
            <form className="filter-bar" onSubmit={handleApplyFilters}>
              <div className="filter-title">
                <SlidersHorizontal size={15} />
                <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}</span>
              </div>

              <select
                aria-label="Filter by Label"
                value={draftFilters.label}
                onChange={(e) => updateDraftFilter("label", e.target.value)}
              >
                <option value="ALL">
                  All Labels ({filterOptions.labels.length})
                </option>
                {filterOptions.labels.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by User ID"
                value={draftFilters.userId}
                onChange={(e) => updateDraftFilter("userId", e.target.value)}
              >
                <option value="ALL">
                  All Authorized User IDs ({filterOptions.userIds.length})
                </option>
                {filterOptions.userIds.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by Product Type"
                value={draftFilters.productType}
                onChange={(e) => updateDraftFilter("productType", e.target.value)}
              >
                <option value="ALL">
                  All Product Types ({filterOptions.productTypes.length})
                </option>
                {filterOptions.productTypes.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by Song"
                value={draftFilters.song}
                onChange={(e) => updateDraftFilter("song", e.target.value)}
              >
                <option value="ALL">
                  All Songs ({filterOptions.songs.length})
                </option>
                {filterOptions.songs.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by Artist"
                value={draftFilters.artist}
                onChange={(e) => updateDraftFilter("artist", e.target.value)}
              >
                <option value="ALL">
                  All Artists ({filterOptions.artists.length})
                </option>
                {filterOptions.artists.map((a) => (
                  <option key={a} value={a}>
                    {formatCommaSeparatedNames(a)}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by ISRC"
                value={draftFilters.isrc}
                onChange={(e) => updateDraftFilter("isrc", e.target.value)}
              >
                <option value="ALL">
                  All ISRCs ({filterOptions.isrcs.length})
                </option>
                {filterOptions.isrcs.map((i) => (
                  <option key={i} value={i}>
                    {i}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by Royalty Month"
                value={draftFilters.royaltyMonth}
                disabled={filterOptions.months.length === 0}
                onChange={(e) => updateDraftFilter("royaltyMonth", e.target.value)}
              >
                {filterOptions.months.length === 0 ? (
                  <option value="ALL">Royalty Month: Data not available</option>
                ) : (
                  <>
                    <option value="ALL">
                      All Months ({filterOptions.months.length})
                    </option>
                    {filterOptions.months.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </>
                )}
              </select>

              <div className="filter-search">
                <Search size={14} />
                <input
                  aria-label="Global search"
                  placeholder="Search song, label, artist, ISRC..."
                  value={draftFilters.q}
                  onChange={(e) => updateDraftFilter("q", e.target.value)}
                />
              </div>

              {hasPendingFilterChanges && (
                <span className="pending-filter-badge">Click GO to apply</span>
              )}

              <FilterActionButtons
                loading={filterBusy}
                canApply={hasPendingFilterChanges}
                canClear={canClearAdminFilters}
                onClear={resetFilters}
              />
            </form>
          )}

          {page === "User Management" && isAdmin ? (
            <AdminUsersPanel
              datasetMeta={datasetInfo}
              onMappingChanged={() => {
                refreshSession();
                loadSummaryAndTransactions();
              }}
            />
          ) : page === "Reports & Exports" ? (
            <section className="reports-page-stack">
              <div className="panel report-panel">
                <div className="tkd-panel-head">
                  <div className="tkd-head-left">
                    <div className="tkd-icon-badge pink">
                      <FileSpreadsheet size={22} />
                    </div>
                    <div className="tkd-head-titles">
                      <h2>{isAdmin ? "Export filtered royalty reports" : "Export my authorized reports"}</h2>
                      <p>
                        Exports reflect strictly your authorized dataset ({formatCount(matchedCount)}{" "}
                        matching transactions{filterSummary ? ` · ${filterSummary}` : ""}).
                      </p>
                    </div>
                  </div>
                </div>
                <div className="export-grid">
                  <div className="export-card">
                    <div>
                      <b>Excel Workbook (.xlsx)</b>
                      <span>
                        6 sheets: Summary, Country Breakdown, Label Breakdown, Product Type Breakdown,
                        Track Breakdown, and 21-column Transactions.
                      </span>
                    </div>
                    <button
                      type="button"
                      className="primary-btn"
                      onClick={handleExportExcel}
                      disabled={matchedCount === 0 || exportBusy}
                    >
                      <ArrowDownToLine size={15} /> {exportBusy ? "Building..." : "Export Excel"}
                    </button>
                  </div>
                  <div className="export-card">
                    <div>
                      <b>Source Metadata CSV (.csv)</b>
                      <span>
                        Exact 21-column CSV stream generated server-side from authorized filtered rows.
                      </span>
                    </div>
                    <button
                      type="button"
                      className="secondary-btn"
                      onClick={handleExportCsv}
                      disabled={matchedCount === 0}
                    >
                      <ArrowDownToLine size={15} /> Export 21-Col CSV
                    </button>
                  </div>
                  <div className="export-card">
                    <div>
                      <b>Royalty Summary PDF (.pdf)</b>
                      <span>
                        Printable report with summary metrics, active filters, Country, Label, Product Type, and Top Tracks.
                      </span>
                    </div>
                    <button
                      type="button"
                      className="secondary-btn"
                      onClick={handleExportPdf}
                      disabled={matchedCount === 0}
                    >
                      <FileText size={15} /> Export PDF Report
                    </button>
                  </div>
                </div>
              </div>

              {isAdmin && (
                <ImportWorkflow
                  existingCount={authorizedCount}
                  datasetInfo={datasetInfo}
                  onCommitImport={handleCommitImport}
                  onRestoreDemo={handleRestoreDemo}
                  onSwitchSource={handleSwitchSource}
                  importHistory={importHistory}
                />
              )}
            </section>
          ) : page === "Import History" && isAdmin ? (
            <div className="panel report-panel">
              <div className="tkd-panel-head">
                <div className="tkd-head-left">
                  <div className="tkd-icon-badge dark">
                    <CalendarDays size={22} />
                  </div>
                  <div className="tkd-head-titles">
                    <h2>Import history</h2>
                    <p>Server-side import and dataset restoration log.</p>
                  </div>
                </div>
                <button
                  type="button"
                  className="primary-btn"
                  onClick={() => handleNavigate("Reports & Exports")}
                >
                  <UploadCloud size={15} /> Import new file
                </button>
              </div>
              {importHistory.length > 0 ? (
                importHistory.map((x, i) => (
                  <div className="import-row" key={`${x.when}-${i}`}>
                    <FileSpreadsheet size={18} />
                    <div>
                      <b>{x.name}</b>
                      <span>
                        {new Date(x.when).toLocaleString()} · {formatCount(x.added)} valid added
                        {x.invalid ? ` · ${formatCount(x.invalid)} invalid rejected` : ""}
                        {x.duplicates ? ` · ${formatCount(x.duplicates)} duplicates skipped` : ""}
                        {" · "}Class: {x.classification || "demo"} · Mode: {x.mode || "replace"}
                        {x.actor ? ` · By: ${x.actor}` : ""}
                      </span>
                    </div>
                    <span className="status approved">{x.result}</span>
                  </div>
                ))
              ) : (
                <div className="empty">No import history entries recorded.</div>
              )}
            </div>
          ) : (
            <>
              <div className="stats-grid">
                <Stat
                  title="Total Streams"
                  value={formatCount(analytics.totalStreams)}
                  icon={Activity}
                  variant="orange"
                  hint={`${formatCount(analytics.recordCount)} filtered records · raw Stream count`}
                />
                <Stat
                  title="Total Royalty"
                  value={formatScaledDecimal(analytics.totalRoyaltyScaled, {
                    minDecimals: 2,
                    maxDecimals: 4,
                  })}
                  icon={Wallet}
                  variant="pink"
                  hint={`Exact: ${formatScaledDecimal(analytics.totalRoyaltyScaled, {
                    minDecimals: 2,
                    maxDecimals: 8,
                  })} · No currency assumed`}
                />
                <Stat
                  title="Countries"
                  value={formatCount(analytics.byCountry.length)}
                  icon={Globe2}
                  variant="blue"
                  hint="Territories with royalty activity"
                />
                <Stat
                  title="Labels"
                  value={formatCount(analytics.byLabel.length)}
                  icon={Tag}
                  variant="dark"
                  hint={`${analytics.byProductType.length} Product Types · ${analytics.byUserId.length} User IDs`}
                />
                <Stat
                  title="Tracks"
                  value={formatCount(analytics.byTrack.length)}
                  icon={Disc3}
                  variant="blue"
                  hint={`${formatCount(analytics.byArtist.length)} Artists · ${formatCount(analytics.byAlbum.length)} Albums`}
                />
              </div>

              <div className="metrics-note">
                <ShieldCheck size={15} />
                <span>
                  <b>Data Integrity Rules Active:</b> Royalty values have no currency column and
                  display without an invented currency symbol.
                  {analytics.emptyColumnHeaders.length > 0 &&
                    ` Blank source columns (${analytics.emptyColumnHeaders.join(", ")}) render as N/A.`}
                  {analytics.upcScientificCount > 0 &&
                    ` ${formatCount(analytics.upcScientificCount)} rows preserve scientific-notation upc values verbatim.`}
                </span>
              </div>

              {page === "Dashboard" && (
                <>
                  <OverviewCharts analytics={analytics} />
                  <TransactionTable
                    rows={txRows}
                    compact
                    title={isAdmin ? "Royalty transactions (All Records)" : "My Royalty transactions"}
                    subtitle={`Showing filtered records (${formatCount(matchedCount)} matching). Click Details on any row to view all 21 source columns.`}
                    searchQuery={appliedFilters.q}
                    loading={filterBusy}
                    onSearchChange={(qVal) => {
                      const nextQ = String(qVal ?? "").trim();
                      setDraftFilters((prev) => ({ ...prev, q: nextQ }));
                      setAppliedFilters((prev) => ({ ...prev, q: nextQ }));
                      setTxPage(1);
                    }}
                    onSearchClear={() => {
                      setDraftFilters((prev) => ({ ...prev, q: "" }));
                      setAppliedFilters((prev) => ({ ...prev, q: "" }));
                      setTxPage(1);
                    }}
                    serverTotalRows={matchedCount}
                    serverPage={txPage}
                    serverTotalPages={txTotalPages}
                    serverPageSize={txPageSize}
                    serverSortKey={txSortKey}
                    serverSortDir={txSortDir}
                    onServerPageChange={setTxPage}
                    onServerPageSizeChange={(sz) => {
                      setTxPageSize(sz);
                      setTxPage(1);
                    }}
                    onServerSortChange={(k, d) => {
                      setTxSortKey(k);
                      setTxSortDir(d);
                      setTxPage(1);
                    }}
                    onExportCsv={handleExportCsv}
                    onExportExcel={handleExportExcel}
                    onViewAll={() => handleNavigate("Transactions")}
                  />
                </>
              )}

              {page === "Royalty Analytics" && (
                <RoyaltyAnalyticsView analytics={analytics} />
              )}

              {page === "Country Breakdown" && (
                <div className="analytics-stack">
                  <section className="panel trend-panel">
                    <div className="tkd-panel-head">
                      <div className="tkd-head-left">
                        <div className="tkd-icon-badge blue">
                          <Globe2 size={22} />
                        </div>
                        <div className="tkd-head-titles">
                          <h2>Royalty distribution across countries (Top 15)</h2>
                          <p>
                            Grouped by source `Country` ISO code alongside regional display names.
                          </p>
                        </div>
                      </div>
                      <span className="chart-label">
                        {analytics.byCountry.length} COUNTRIES
                      </span>
                    </div>
                    <ResponsiveContainer width="100%" height={250}>
                      <BarChart
                        data={countryChartData}
                        margin={{ top: 12, right: 14, left: 6, bottom: 10 }}
                      >
                        <CartesianGrid stroke="#eceff3" vertical={false} />
                        <XAxis
                          dataKey="code"
                          axisLine={false}
                          tickLine={false}
                          tick={{ fill: "#344767", fontSize: 11 }}
                        />
                        <YAxis
                          axisLine={false}
                          tickLine={false}
                          tick={{ fill: "#7b809a", fontSize: 10 }}
                        />
                        <Tooltip
                          formatter={(val) => [
                            Number(val).toLocaleString("en-US", { maximumFractionDigits: 6 }),
                            "Royalty",
                          ]}
                          labelFormatter={(code) => `${code} · ${getCountryDisplayName(code)}`}
                        />
                        <Bar dataKey="royalty" fill="#1e88e5" radius={[5, 5, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </section>

                  <BreakdownTable
                    title="Country-wise Royalty Breakdown"
                    subtitle="All territories matching the active filters."
                    rows={analytics.byCountry}
                    getRowKey={(r) => r.code}
                    searchPlaceholder="Search country code or name..."
                    pageSizeDefault={25}
                    columns={[
                      {
                        key: "code",
                        label: "Country",
                        sortType: "string",
                        render: (r) => <span className="code-pill">{r.code}</span>,
                      },
                      {
                        key: "name",
                        label: "Region Name",
                        sortType: "string",
                        render: (r) => <b>{r.name}</b>,
                      },
                      {
                        key: "count",
                        label: "Transactions",
                        sortType: "number",
                        render: (r) => formatCount(r.count),
                      },
                      {
                        key: "uniqueTracks",
                        label: "Unique Tracks",
                        sortType: "number",
                        render: (r) => formatCount(r.uniqueTracks),
                      },
                      {
                        key: "uniqueLabels",
                        label: "Labels",
                        sortType: "number",
                        render: (r) => formatCount(r.uniqueLabels),
                      },
                      {
                        key: "topProductType",
                        label: "Top Product Type",
                        sortType: "string",
                        render: (r) => (
                          <span className="type-pill neutral">{r.topProductType || "—"}</span>
                        ),
                      },
                      {
                        key: "streams",
                        label: "Streams",
                        sortType: "number",
                        render: (r) => formatCount(r.streams),
                      },
                      {
                        key: "royaltyScaled",
                        label: "Total Royalty",
                        sortType: "bigint",
                        render: (r) => (
                          <b>
                            {formatScaledDecimal(r.royaltyScaled, {
                              minDecimals: 2,
                              maxDecimals: 8,
                            })}
                          </b>
                        ),
                      },
                      {
                        key: "sharePct",
                        label: "Share %",
                        sortType: "number",
                        render: (r) => `${r.sharePct.toFixed(2)}%`,
                      },
                    ]}
                    footnote="Totals are decimal-safe raw source sums without assumed currency conversion."
                  />
                </div>
              )}

              {page === "Transactions" && (
                <TransactionTable
                  rows={txRows}
                  title={isAdmin ? "Full Royalty Transactions Ledger" : "My Authorized Transactions"}
                  subtitle={`Showing ${formatCount(matchedCount)} matching records out of ${formatCount(
                    authorizedCount
                  )} authorized records. Toggle 'All 21 cols' or click Details on any row.`}
                  searchQuery={appliedFilters.q}
                  loading={filterBusy}
                  onSearchChange={(qVal) => {
                    const nextQ = String(qVal ?? "").trim();
                    setDraftFilters((prev) => ({ ...prev, q: nextQ }));
                    setAppliedFilters((prev) => ({ ...prev, q: nextQ }));
                    setTxPage(1);
                  }}
                  onSearchClear={() => {
                    setDraftFilters((prev) => ({ ...prev, q: "" }));
                    setAppliedFilters((prev) => ({ ...prev, q: "" }));
                    setTxPage(1);
                  }}
                  serverTotalRows={matchedCount}
                  serverPage={txPage}
                  serverTotalPages={txTotalPages}
                  serverPageSize={txPageSize}
                  serverSortKey={txSortKey}
                  serverSortDir={txSortDir}
                  onServerPageChange={setTxPage}
                  onServerPageSizeChange={(sz) => {
                    setTxPageSize(sz);
                    setTxPage(1);
                  }}
                  onServerSortChange={(k, d) => {
                    setTxSortKey(k);
                    setTxSortDir(d);
                    setTxPage(1);
                  }}
                  onExportCsv={handleExportCsv}
                  onExportExcel={handleExportExcel}
                />
              )}
            </>
          )}

          <footer>
            © 2026 TKD. Royalty analytics portal <span>·</span>{" "}
            {datasetInfo?.isSynthetic
              ? "Active Synthetic Test Dataset (TKD_Synthetic_Test_Metadata.csv — Non-Production)"
              : datasetInfo?.isDemo
              ? "Active Demo Working Dataset (Metadata-Format.csv — Non-Production)"
              : "Production Dataset Mode"}{" "}
            <span>·</span>{" "}
            {storageMode === "postgres"
              ? "PostgreSQL Persistent Storage"
              : storageMode === "vercel-ephemeral"
              ? "Vercel Ephemeral (/tmp)"
              : "Server-enforced RBAC"}
          </footer>
        </div>
        )}
      </main>
    </div>
  );
}

function Stat({ title, value, icon: Icon, hint, variant = "blue" }) {
  return (
    <div className="stat-card">
      <div className="stat-card-top">
        <div className={`tkd-icon-badge sm ${variant}`}>
          <Icon size={20} />
        </div>
        <div className="stat-meta">
          <span>{title}</span>
          <strong>{value}</strong>
        </div>
      </div>
      <div className="stat-card-divider" />
      <small>{hint}</small>
    </div>
  );
}

export default App;
