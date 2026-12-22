import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, ShieldCheck } from "lucide-react";
import {
  fetchExportWorkbookData,
  fetchRoyaltySummary,
  fetchRoyaltyTransactions,
  getCsvExportDownloadUrl,
} from "../../utils/apiClient";
import { computeAnalytics } from "../../utils/analytics";
import { formatCount } from "../../utils/decimal";
import { exportRoyaltyPdf, exportWorkbookXlsx } from "../../utils/exports";
import UserOverviewPage from "./UserOverviewPage";
import MyRoyaltiesPage from "./MyRoyaltiesPage";
import { MonthlyReportsPage, YearlyReportsPage } from "./PeriodReportsPages";
import {
  CountriesPage,
  DownloadsReportsPage,
  SongsAndAlbumsPage,
} from "./CatalogCountriesDownloadsPages";
import PlatformsPage from "./PlatformsPage";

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

const PAGE_DESCRIPTIONS = {
  Dashboard: "Your key earnings, streams, catalogue totals, and recent royalty updates.",
  "My Royalties": "Search, sort, and browse every royalty payout linked to your account.",
  "Monthly Reports": "Select a month and year to review earnings and compare against the prior month.",
  "Yearly Reports": "Select a year to see annual royalty totals and month-by-month performance.",
  "Songs & Albums": "Explore how each of your songs and albums is performing.",
  Countries: "See where listeners are streaming your music and compare royalties across countries.",
  Platforms: "Compare royalties, streams, and top songs across each streaming platform.",
  "Downloads / Reports": "Download simple Excel, CSV, or PDF royalty statements for your account.",
};

export default function UserPortal({
  page,
  currentUser,
  datasetInfo,
  onNavigate,
  onUnauthorized,
  onAccountMetaChange,
}) {
  const [summaryAnalytics, setSummaryAnalytics] = useState(EMPTY_ANALYTICS);
  const [filterOptions, setFilterOptions] = useState(EMPTY_FILTER_OPTIONS);
  const [initialScopedOptions, setInitialScopedOptions] = useState(null);
  const [authorizedCount, setAuthorizedCount] = useState(0);
  const [mappingStatus, setMappingStatus] = useState("MAPPED_ACTIVE");
  const [recentRows, setRecentRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [exportBusy, setExportBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const loadAccountOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const [sumRes, recentRes] = await Promise.all([
        fetchRoyaltySummary({}),
        fetchRoyaltyTransactions({}, { sortKey: "recent", sortDir: "desc", page: 1, pageSize: 6 }),
      ]);
      setSummaryAnalytics(sumRes.analytics || EMPTY_ANALYTICS);
      setFilterOptions(sumRes.filterOptions || EMPTY_FILTER_OPTIONS);
      setInitialScopedOptions(sumRes.scopedOptions || null);
      setAuthorizedCount(sumRes.authorizedCount || 0);
      setMappingStatus(sumRes.mappingStatus || "MAPPED_ACTIVE");
      setRecentRows(recentRes.rows || []);
      if (onAccountMetaChange) {
        onAccountMetaChange({
          authorizedCount: sumRes.authorizedCount || 0,
          mappingStatus: sumRes.mappingStatus || "MAPPED_ACTIVE",
        });
      }
    } catch (err) {
      if (err.status === 401) {
        onUnauthorized();
        return;
      }
      setErrorMsg(err.message || "Unable to load your account royalty data.");
    } finally {
      setLoading(false);
    }
  }, [onUnauthorized, onAccountMetaChange]);

  useEffect(() => {
    loadAccountOverview();
  }, [loadAccountOverview]);

  const buildFilterSummaryText = (filters = {}) => {
    const parts = [];
    if (currentUser?.mappedUserIds?.length) {
      parts.push(`Account=${currentUser.mappedUserIds.join(", ")}`);
    }
    if (filters.country && filters.country !== "ALL") parts.push(`Country=${filters.country}`);
    if (filters.artist && filters.artist !== "ALL") parts.push(`Artist=${filters.artist}`);
    if (filters.song && filters.song !== "ALL") parts.push(`Song=${filters.song}`);
    if (filters.album && filters.album !== "ALL") parts.push(`Album=${filters.album}`);
    if (filters.dspPlatform && filters.dspPlatform !== "ALL") {
      parts.push(`Platform=${filters.dspPlatform}`);
    }
    if (filters.royaltyMonth && filters.royaltyMonth !== "ALL") {
      parts.push(`Period=${filters.royaltyMonth}`);
    }
    if (filters.royaltyYear && filters.royaltyYear !== "ALL") {
      parts.push(`Year=${filters.royaltyYear}`);
    }
    if (filters.q) parts.push(`Search="${filters.q}"`);
    return parts.join(" | ");
  };

  const handleDownloadExcel = async (filters = {}, fileName = "TKD_My_Royalty_Report.xlsx") => {
    setExportBusy(true);
    setErrorMsg("");
    try {
      const wbData = await fetchExportWorkbookData(filters);
      exportWorkbookXlsx({
        rows: wbData.rows,
        analytics: wbData.analytics,
        datasetInfo: wbData.datasetMeta || datasetInfo,
        filterSummary: buildFilterSummaryText(filters),
        fileName,
      });
    } catch (err) {
      setErrorMsg(err.message || "Excel export failed.");
    } finally {
      setExportBusy(false);
    }
  };

  const handleDownloadCsv = (filters = {}, fileName) => {
    const url = getCsvExportDownloadUrl(filters);
    const link = document.createElement("a");
    link.href = url;
    if (fileName) link.download = fileName;
    link.click();
  };

  const handleDownloadPdf = async (
    filters = {},
    fileName = "TKD_My_Royalty_Summary.pdf",
    reportTitle = "TKD Customer Royalty Summary"
  ) => {
    setExportBusy(true);
    setErrorMsg("");
    try {
      const res = await fetchRoyaltySummary(filters);
      exportRoyaltyPdf({
        analytics: res.analytics,
        datasetInfo: res.datasetMeta || datasetInfo,
        filterSummary: buildFilterSummaryText(filters),
        fileName,
        reportTitle,
      });
    } catch (err) {
      setErrorMsg(err.message || "PDF export failed.");
    } finally {
      setExportBusy(false);
    }
  };

  return (
    <div className="content">
      {/* Clean Page Title Header */}
      <div className="page-heading">
        <div>
          <div className="eyebrow">
            {datasetInfo?.isSynthetic
              ? "TKD ROYALTY PORTAL · SYNTHETIC TEST DATA (USER-WISE)"
              : datasetInfo?.isDemo
              ? "TKD ROYALTY PORTAL · DEMO SAMPLE DATA (USER-WISE)"
              : "MY ROYALTY PORTAL"}
          </div>
          <h1>{page}</h1>
          <p>{PAGE_DESCRIPTIONS[page] || "View your personal music royalties and reports."}</p>
        </div>
      </div>

      {/* Single Clean Test / Demo Mode Indicator */}
      {datasetInfo?.isDemo && (
        <div className="user-demo-pill-bar" role="status">
          <AlertTriangle size={15} />
          <span>
            <b>{datasetInfo?.isSynthetic ? "Synthetic Test Data:" : "Sample Demo Mode:"}</b> Showing{" "}
            {formatCount(authorizedCount)} records scoped strictly to your User ID (
            {currentUser?.mappedUserIds?.join(", ") || currentUser?.email} · non-production).
          </span>
        </div>
      )}

      {mappingStatus === "UNMAPPED_PENDING" && (
        <div className="vps-blocker-card" style={{ marginBottom: 18 }}>
          <div className="vps-blocker-head">
            <ShieldCheck size={18} />
            <div>
              <b>Account Pending Administrator Setup</b>
              <span>
                Your account (<b>{currentUser.email}</b>) has not been linked to a music catalogue yet.
                Once an administrator completes setup, your royalty pages will populate automatically.
              </span>
            </div>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="warning-banner" style={{ marginBottom: 14 }}>
          <AlertTriangle size={16} />
          <span>{errorMsg}</span>
        </div>
      )}

      {page === "Dashboard" && (
        <UserOverviewPage
          analytics={summaryAnalytics}
          recentRows={recentRows}
          loading={loading}
          onNavigate={onNavigate}
        />
      )}

      {page === "My Royalties" && (
        <MyRoyaltiesPage
          filterOptions={filterOptions}
          onDownloadExcel={handleDownloadExcel}
          onDownloadCsv={handleDownloadCsv}
          exportBusy={exportBusy}
        />
      )}

      {page === "Monthly Reports" && (
        <MonthlyReportsPage
          onNavigate={onNavigate}
          onDownloadExcel={handleDownloadExcel}
          onDownloadCsv={handleDownloadCsv}
          exportBusy={exportBusy}
        />
      )}

      {page === "Yearly Reports" && (
        <YearlyReportsPage
          onNavigate={onNavigate}
          onDownloadExcel={handleDownloadExcel}
          onDownloadCsv={handleDownloadCsv}
          exportBusy={exportBusy}
        />
      )}

      {page === "Songs & Albums" && (
        <SongsAndAlbumsPage filterOptions={filterOptions} />
      )}

      {page === "Countries" && (
        <CountriesPage
          filterOptions={filterOptions}
          initialScopedOptions={initialScopedOptions}
        />
      )}

      {page === "Platforms" && (
        <PlatformsPage
          hasPlatformData={Boolean(summaryAnalytics?.hasPlatformData)}
          filterOptions={filterOptions}
          initialScopedOptions={initialScopedOptions}
          onNavigate={onNavigate}
          onDownloadExcel={handleDownloadExcel}
          onDownloadCsv={handleDownloadCsv}
          exportBusy={exportBusy}
        />
      )}

      {page === "Downloads / Reports" && (
        <DownloadsReportsPage
          authorizedCount={authorizedCount}
          filterOptions={filterOptions}
          onDownloadExcel={handleDownloadExcel}
          onDownloadCsv={handleDownloadCsv}
          onDownloadPdf={handleDownloadPdf}
          exportBusy={exportBusy}
        />
      )}

      <footer>
        © 2026 TKD. Royalty Portal <span>·</span> Account:{" "}
        {currentUser.mappedUserIds?.length
          ? currentUser.mappedUserIds.join(", ")
          : currentUser.email}
      </footer>
    </div>
  );
}
