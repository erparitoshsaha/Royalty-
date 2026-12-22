import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowDownToLine,
  CalendarClock,
  Disc3,
  FileSpreadsheet,
  FileText,
  Globe2,
  Music2,
  Radio,
  Search,
  SlidersHorizontal,
  TrendingUp,
  Users,
} from "lucide-react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import BreakdownTable from "../BreakdownTable";
import FilterActionButtons, {
  areFiltersEqual,
  hasActiveFilters,
  validateFilterDraft,
} from "../FilterActionButtons";
import { getCountryDisplayName } from "../../schema/metadataSchema";
import { fetchPeriodAnalytics, fetchRoyaltySummary } from "../../utils/apiClient";
import { formatCount, formatScaledDecimal } from "../../utils/decimal";
import { formatCommaSeparatedNames } from "../../utils/analytics";
import { SimpleChartTooltip, SimpleStatCard } from "./UserShared";

const DEFAULT_SONGS_FILTERS = {
  artist: "ALL",
  album: "ALL",
  productType: "ALL",
  q: "",
};

export function SongsAndAlbumsPage({ filterOptions }) {
  const [viewMode, setViewMode] = useState("songs");
  const [draftFilters, setDraftFilters] = useState(() => ({
    ...DEFAULT_SONGS_FILTERS,
  }));
  const [appliedFilters, setAppliedFilters] = useState(() => ({
    ...DEFAULT_SONGS_FILTERS,
  }));
  const [filterError, setFilterError] = useState("");

  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  const hasPendingChanges = useMemo(
    () => !areFiltersEqual(draftFilters, appliedFilters),
    [draftFilters, appliedFilters]
  );

  const canClearFilters = useMemo(
    () =>
      hasActiveFilters(draftFilters, DEFAULT_SONGS_FILTERS) ||
      hasActiveFilters(appliedFilters, DEFAULT_SONGS_FILTERS),
    [draftFilters, appliedFilters]
  );

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setErrorMsg("");
      try {
        const res = await fetchRoyaltySummary(appliedFilters);
        if (!active) return;
        setAnalytics(res.analytics);
      } catch (err) {
        if (!active) return;
        setErrorMsg(err.message || "Unable to load catalogue performance.");
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [appliedFilters]);

  const updateDraft = (key, value) => {
    setFilterError("");
    setDraftFilters((prev) => ({ ...prev, [key]: value }));
  };

  const handleGoSubmit = (e) => {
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
  };

  const resetFilters = () => {
    setFilterError("");
    setDraftFilters({ ...DEFAULT_SONGS_FILTERS });
    setAppliedFilters({ ...DEFAULT_SONGS_FILTERS });
  };

  return (
    <div className="user-page-stack">
      <div className="user-stats-grid-3">
        <SimpleStatCard
          title="Songs"
          value={formatCount(analytics?.byTrack?.length || 0)}
          icon={Music2}
          variant="pink"
          subtitle="Tracks matching your filters"
        />
        <SimpleStatCard
          title="Albums"
          value={formatCount(analytics?.namedAlbumsCount ?? analytics?.byAlbum?.length ?? 0)}
          icon={Disc3}
          variant="blue"
          subtitle="Releases in selection"
        />
        <SimpleStatCard
          title="Artists"
          value={formatCount(analytics?.byArtist?.length || 0)}
          icon={Users}
          variant="orange"
          subtitle="Performing artists featured"
        />
      </div>

      {/* Catalogue Search & Filters (applies on GO) */}
      <form className="filter-bar" onSubmit={handleGoSubmit}>
        <div className="filter-title">
          <SlidersHorizontal size={15} />
          <span>Filter Music</span>
        </div>

        <div className="filter-search">
          <Search size={14} />
          <input
            aria-label="Search songs or albums"
            placeholder="Search song, artist, or album..."
            value={draftFilters.q}
            onChange={(e) => updateDraft("q", e.target.value)}
          />
        </div>

        <select
          aria-label="Filter by Artist"
          value={draftFilters.artist}
          onChange={(e) => updateDraft("artist", e.target.value)}
        >
          <option value="ALL">All Artists ({(filterOptions?.artists || []).length})</option>
          {(filterOptions?.artists || []).map((a) => (
            <option key={a} value={a}>
              {formatCommaSeparatedNames(a)}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by Album"
          value={draftFilters.album}
          onChange={(e) => updateDraft("album", e.target.value)}
        >
          <option value="ALL">All Albums ({(filterOptions?.albums || []).length})</option>
          {(filterOptions?.albums || []).map((al) => (
            <option key={al} value={al}>
              {al}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by Product Type"
          value={draftFilters.productType}
          onChange={(e) => updateDraft("productType", e.target.value)}
        >
          <option value="ALL">
            All Product Types ({(filterOptions?.productTypes || []).length})
          </option>
          {(filterOptions?.productTypes || []).map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>

        {hasPendingChanges && (
          <span className="pending-filter-badge">Click GO to apply</span>
        )}

        <FilterActionButtons
          loading={loading}
          canApply={hasPendingChanges}
          canClear={canClearFilters}
          onClear={resetFilters}
        />
      </form>

      {(errorMsg || filterError) && (
        <div className="warning-banner">{filterError || errorMsg}</div>
      )}

      <div className="subtabs">
        <button
          type="button"
          className={viewMode === "songs" ? "active" : ""}
          onClick={() => setViewMode("songs")}
        >
          Song Performance ({formatCount(analytics?.byTrack?.length || 0)})
        </button>
        <button
          type="button"
          className={viewMode === "albums" ? "active" : ""}
          onClick={() => setViewMode("albums")}
        >
          Album Performance ({formatCount(analytics?.byAlbum?.length || 0)})
        </button>
      </div>

      {loading && !analytics ? (
        <div className="panel report-panel">
          <div className="empty">Loading songs &amp; albums...</div>
        </div>
      ) : viewMode === "songs" ? (
        <BreakdownTable
          title="Song-wise Performance"
          subtitle="Ranked by total royalty earned across each song."
          rows={analytics?.byTrack || []}
          getRowKey={(r) => `${r.isrc}-${r.song}`}
          searchPlaceholder="Quick filter songs..."
          pageSizeDefault={15}
          columns={[
            { key: "song", label: "Song", sortType: "string", render: (r) => <b>{r.song}</b> },
            {
              key: "artists",
              label: "Artist",
              sortType: "string",
              render: (r) => formatCommaSeparatedNames(r.artists),
            },
            { key: "album", label: "Album", sortType: "string" },
            {
              key: "productTypes",
              label: "Product Type",
              sortType: "string",
              searchValue: (r) => (r.productTypes || []).join(", "),
              render: (r) => {
                const pts = r.productTypes || [];
                if (pts.length === 0) return <span className="muted-dash">—</span>;
                const visible = pts.slice(0, 3);
                return (
                  <div className="chip-wrap">
                    {visible.map((code) => (
                      <span key={code} className="type-pill neutral">
                        {code}
                      </span>
                    ))}
                    {pts.length > 3 && (
                      <span className="muted-dash">+{pts.length - 3} more</span>
                    )}
                  </div>
                );
              },
            },
            {
              key: "uniqueCountries",
              label: "Countries",
              sortType: "number",
              render: (r) => formatCount(r.uniqueCountries),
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
                <b>{formatScaledDecimal(r.royaltyScaled, { minDecimals: 2, maxDecimals: 6 })}</b>
              ),
            },
            {
              key: "sharePct",
              label: "Share %",
              sortType: "number",
              render: (r) => `${r.sharePct.toFixed(1)}%`,
            },
          ]}
        />
      ) : (
        <BreakdownTable
          title="Album-wise Performance"
          subtitle="Grouped by release / album title."
          rows={analytics?.byAlbum || []}
          getRowKey={(r) => r.name}
          searchPlaceholder="Quick filter albums..."
          pageSizeDefault={15}
          columns={[
            { key: "name", label: "Album", sortType: "string", render: (r) => <b>{r.name}</b> },
            { key: "artists", label: "Artist(s)", sortType: "string" },
            {
              key: "uniqueTracks",
              label: "Songs",
              sortType: "number",
              render: (r) => formatCount(r.uniqueTracks),
            },
            {
              key: "productTypes",
              label: "Product Type",
              sortType: "string",
              searchValue: (r) => (r.productTypes || []).join(", "),
              render: (r) => {
                const pts = r.productTypes || [];
                if (pts.length === 0) return <span className="muted-dash">—</span>;
                const visible = pts.slice(0, 3);
                return (
                  <div className="chip-wrap">
                    {visible.map((code) => (
                      <span key={code} className="type-pill neutral">
                        {code}
                      </span>
                    ))}
                    {pts.length > 3 && (
                      <span className="muted-dash">+{pts.length - 3} more</span>
                    )}
                  </div>
                );
              },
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
                <b>{formatScaledDecimal(r.royaltyScaled, { minDecimals: 2, maxDecimals: 6 })}</b>
              ),
            },
            {
              key: "sharePct",
              label: "Share %",
              sortType: "number",
              render: (r) => `${r.sharePct.toFixed(1)}%`,
            },
          ]}
        />
      )}
    </div>
  );
}

const DEFAULT_COUNTRY_FILTERS = {
  country: "ALL",
  monthNum: "ALL",
  royaltyYear: "ALL",
  q: "",
};

export function CountriesPage({ filterOptions, initialScopedOptions }) {
  const [draftFilters, setDraftFilters] = useState(() => ({
    ...DEFAULT_COUNTRY_FILTERS,
  }));
  const [appliedFilters, setAppliedFilters] = useState(() => ({
    ...DEFAULT_COUNTRY_FILTERS,
  }));
  const [filterError, setFilterError] = useState("");
  const [analytics, setAnalytics] = useState(null);
  const [scopedOptions, setScopedOptions] = useState(initialScopedOptions || null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setErrorMsg("");
      try {
        const res = await fetchRoyaltySummary({
          ...appliedFilters,
          includeCountryInSearch: true,
        });
        if (!active) return;
        setAnalytics(res.analytics);
        if (res.scopedOptions) setScopedOptions(res.scopedOptions);
      } catch (err) {
        if (!active) return;
        setErrorMsg(err.message || "Unable to load country analytics.");
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [appliedFilters]);

  const byCountryIndex =
    (scopedOptions || initialScopedOptions)?.cascadeIndex?.byCountry || null;
  const availableCountries = filterOptions?.countries || [];

  const draftCountryMeta =
    draftFilters.country !== "ALL" ? byCountryIndex?.[draftFilters.country] || null : null;
  const availableMonths =
    draftFilters.country !== "ALL"
      ? draftCountryMeta?.months || scopedOptions?.countryMonths || []
      : [];
  const availableYears =
    draftFilters.country !== "ALL"
      ? draftCountryMeta?.yearsByMonth?.[draftFilters.monthNum] ||
        draftCountryMeta?.yearsByMonth?.ALL ||
        scopedOptions?.countryYears ||
        []
      : [];

  const hasPendingChanges = useMemo(
    () => !areFiltersEqual(draftFilters, appliedFilters),
    [draftFilters, appliedFilters]
  );

  const canClearFilters = useMemo(
    () =>
      hasActiveFilters(draftFilters, DEFAULT_COUNTRY_FILTERS) ||
      hasActiveFilters(appliedFilters, DEFAULT_COUNTRY_FILTERS),
    [draftFilters, appliedFilters]
  );

  const handleDraftCountryChange = (nextCountry) => {
    setFilterError("");
    if (nextCountry === "ALL") {
      setDraftFilters((prev) => ({
        ...prev,
        country: "ALL",
        monthNum: "ALL",
        royaltyYear: "ALL",
      }));
      return;
    }
    const nextYears = byCountryIndex?.[nextCountry]?.yearsByMonth?.ALL || [];
    const nextYr = nextYears.length > 0 ? nextYears[nextYears.length - 1] : "ALL";
    setDraftFilters((prev) => ({
      ...prev,
      country: nextCountry,
      monthNum: "ALL",
      royaltyYear: nextYr,
    }));
  };

  const handleDraftMonthChange = (nextMonth) => {
    setFilterError("");
    const nextYears =
      draftCountryMeta?.yearsByMonth?.[nextMonth] ||
      draftCountryMeta?.yearsByMonth?.ALL ||
      [];
    const nextYr = nextYears.includes(draftFilters.royaltyYear)
      ? draftFilters.royaltyYear
      : nextYears.length > 0
      ? nextYears[nextYears.length - 1]
      : "ALL";
    setDraftFilters((prev) => ({
      ...prev,
      monthNum: nextMonth,
      royaltyYear: nextYr,
    }));
  };

  const handleGoSubmit = (e) => {
    if (e?.preventDefault) e.preventDefault();
    const check = validateFilterDraft(draftFilters);
    if (!check.valid) {
      setFilterError(check.error);
      return;
    }
    const normalized = { ...check.filters };
    if (normalized.country === "ALL") {
      normalized.monthNum = "ALL";
      normalized.royaltyYear = "ALL";
    } else if (availableYears.length > 0 && !availableYears.includes(normalized.royaltyYear)) {
      normalized.royaltyYear = availableYears[availableYears.length - 1];
    }
    setFilterError("");
    if (areFiltersEqual(normalized, appliedFilters)) return;
    setDraftFilters(normalized);
    setAppliedFilters(normalized);
  };

  const resetFilters = () => {
    setFilterError("");
    setDraftFilters({ ...DEFAULT_COUNTRY_FILTERS });
    setAppliedFilters({ ...DEFAULT_COUNTRY_FILTERS });
  };

  const byCountry = analytics?.byCountry || [];
  const byTrack = analytics?.byTrack || [];
  const byDsp = analytics?.byDsp || [];
  const byRoyaltyMonth = analytics?.byRoyaltyMonth || [];
  const topByRoyalty = byCountry[0];

  const appliedCountry = appliedFilters.country;
  const appliedMonthNum = appliedFilters.monthNum;
  const appliedYear = appliedFilters.royaltyYear;

  const appliedMonthsForLabel =
    appliedCountry !== "ALL"
      ? byCountryIndex?.[appliedCountry]?.months || availableMonths
      : [];

  const selectedCountryName =
    appliedCountry !== "ALL"
      ? getCountryDisplayName(appliedCountry) || appliedCountry
      : "All Countries";
  const selectedMonthLabel =
    appliedMonthNum !== "ALL"
      ? appliedMonthsForLabel.find((m) => m.value === appliedMonthNum)?.label ||
        `Month ${appliedMonthNum}`
      : "";
  const selectionLabel = [
    selectedCountryName,
    selectedMonthLabel || null,
    appliedYear !== "ALL" ? appliedYear : null,
  ]
    .filter(Boolean)
    .join(" · ");

  // Chart data: when a specific country is chosen, plot monthly trend (if present) or top songs in that country; otherwise compare countries
  const chartMode =
    appliedCountry !== "ALL"
      ? byRoyaltyMonth.length > 1
        ? "monthly"
        : "songs"
      : "countries";

  const chartData =
    chartMode === "monthly"
      ? byRoyaltyMonth.map((m) => ({
          name: m.shortLabel || m.month,
          fullName: m.label || m.month,
          royalty: m.royaltyNum,
          royaltyScaled: m.royaltyScaled,
          streams: m.streams,
          count: m.count,
        }))
      : chartMode === "songs"
      ? byTrack.slice(0, 12).map((t) => ({
          name: t.song.length > 16 ? `${t.song.slice(0, 15)}…` : t.song,
          fullName: `${t.song} — ${formatCommaSeparatedNames(t.artists)}`,
          royalty: t.royaltyNum,
          royaltyScaled: t.royaltyScaled,
          streams: t.streams,
          count: t.count,
        }))
      : byCountry.slice(0, 12).map((c) => ({
          name: c.code,
          fullName: c.name && c.name !== c.code ? `${c.name} (${c.code})` : c.code,
          royalty: c.royaltyNum,
          royaltyScaled: c.royaltyScaled,
          streams: c.streams,
          count: c.count,
          sharePct: c.sharePct,
        }));

  return (
    <div className="user-page-stack">
      {/* Guided Country -> Month -> Year Selection Controls (applies on GO) */}
      <form className="panel report-controls-card" onSubmit={handleGoSubmit}>
        <div className="report-controls-left" style={{ flexWrap: "wrap", width: "100%" }}>
          <div className="control-group">
            <label htmlFor="country-step-select">1. Select Country</label>
            <select
              id="country-step-select"
              aria-label="1. Select Country"
              value={draftFilters.country}
              onChange={(e) => handleDraftCountryChange(e.target.value)}
            >
              <option value="ALL">All Countries ({availableCountries.length})</option>
              {availableCountries.map((c) => {
                const region = getCountryDisplayName(c);
                return (
                  <option key={c} value={c}>
                    {region && region !== c ? `${region} (${c})` : c}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="control-group">
            <label htmlFor="country-month-select">2. Select Month</label>
            <select
              id="country-month-select"
              aria-label="2. Select Month"
              value={draftFilters.monthNum}
              disabled={draftFilters.country === "ALL" || availableMonths.length === 0}
              onChange={(e) => handleDraftMonthChange(e.target.value)}
            >
              <option value="ALL">
                {draftFilters.country === "ALL"
                  ? "Select a country first"
                  : availableMonths.length === 0
                  ? "No monthly dates in dataset"
                  : `All Available Months (${availableMonths.length})`}
              </option>
              {availableMonths.map((mo) => (
                <option key={mo.value} value={mo.value}>
                  {mo.label}
                </option>
              ))}
            </select>
          </div>

          <div className="control-group">
            <label htmlFor="country-year-select">3. Select Year</label>
            <select
              id="country-year-select"
              aria-label="3. Select Year"
              value={
                draftFilters.country !== "ALL" &&
                availableYears.includes(draftFilters.royaltyYear)
                  ? draftFilters.royaltyYear
                  : availableYears[availableYears.length - 1] || "ALL"
              }
              disabled={draftFilters.country === "ALL" || availableYears.length === 0}
              onChange={(e) => {
                setFilterError("");
                setDraftFilters((prev) => ({ ...prev, royaltyYear: e.target.value }));
              }}
            >
              {draftFilters.country === "ALL" || availableYears.length === 0 ? (
                <option value="ALL">
                  {draftFilters.country === "ALL"
                    ? "Select a country first"
                    : "No year dates in dataset"}
                </option>
              ) : (
                availableYears.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="control-group control-group-search">
            <label htmlFor="country-song-search">Filter Songs / Countries</label>
            <div className="filter-search" style={{ width: "100%" }}>
              <Search size={14} />
              <input
                id="country-song-search"
                aria-label="Search country or song"
                placeholder="Search song, artist, or country..."
                value={draftFilters.q}
                onChange={(e) => {
                  setFilterError("");
                  setDraftFilters((prev) => ({ ...prev, q: e.target.value }));
                }}
              />
            </div>
          </div>

          {hasPendingChanges && (
            <span className="pending-filter-badge">Click GO to apply</span>
          )}

          <FilterActionButtons
            loading={loading}
            canApply={hasPendingChanges}
            canClear={canClearFilters}
            onClear={resetFilters}
          />
        </div>

        {/* Clickable Country Chips showing available markets (updates draft; click GO to load) */}
        {availableCountries.length > 0 && (
          <div className="chip-wrap" style={{ width: "100%", marginTop: 10 }}>
            <button
              type="button"
              className={`type-pill ${draftFilters.country === "ALL" ? "active-chip" : "neutral"}`}
              style={{ cursor: "pointer", border: "none" }}
              onClick={() => handleDraftCountryChange("ALL")}
            >
              All Countries ({availableCountries.length})
            </button>
            {availableCountries.map((c) => {
              const region = getCountryDisplayName(c);
              return (
                <button
                  key={c}
                  type="button"
                  className={`type-pill ${draftFilters.country === c ? "active-chip" : "neutral"}`}
                  style={{ cursor: "pointer", border: "none" }}
                  onClick={() => handleDraftCountryChange(c)}
                >
                  {region && region !== c ? `${region} (${c})` : c}
                </button>
              );
            })}
          </div>
        )}
      </form>

      {/* 3 Simple Result Summary Cards for Selection */}
      <div className="user-stats-grid-3">
        <SimpleStatCard
          title={`Royalty — ${selectionLabel}`}
          value={formatScaledDecimal(analytics?.totalRoyaltyScaled || 0n, {
            minDecimals: 2,
            maxDecimals: 4,
          })}
          icon={TrendingUp}
          variant="pink"
          subtitle={`${formatCount(analytics?.recordCount || 0)} matching records`}
        />
        <SimpleStatCard
          title={`Streams — ${selectionLabel}`}
          value={formatCount(analytics?.totalStreams || 0)}
          icon={Music2}
          variant="orange"
          subtitle="Total streams for current selection"
        />
        <SimpleStatCard
          title={appliedCountry === "ALL" ? "Countries Reached" : "Songs in Selection"}
          value={formatCount(appliedCountry === "ALL" ? byCountry.length : byTrack.length)}
          icon={Globe2}
          variant="blue"
          subtitle={
            appliedCountry === "ALL"
              ? topByRoyalty
                ? `Top market: ${topByRoyalty.name || topByRoyalty.code} (${topByRoyalty.sharePct.toFixed(1)}%)`
                : "Markets in your account"
              : `${byCountry[0] ? `${byCountry[0].name || byCountry[0].code}` : selectedCountryName} track count`
          }
        />
      </div>

      {(errorMsg || filterError) && (
        <div className="warning-banner">{filterError || errorMsg}</div>
      )}

      {/* Simple Selection Chart */}
      <section className="panel chart-panel">
        <div className="tkd-panel-head">
          <div className="tkd-head-left">
            <div className="tkd-icon-badge blue">
              <Globe2 size={21} />
            </div>
            <div className="tkd-head-titles">
              <h2>
                {chartMode === "monthly"
                  ? `Monthly Performance in ${selectionLabel}`
                  : chartMode === "songs"
                  ? `Top Songs in ${selectionLabel}`
                  : "Country Comparison: Royalties & Streams (Top 12)"}
              </h2>
              <p>
                {chartMode === "monthly"
                  ? "Royalty earnings and stream count across months matching your selection."
                  : chartMode === "songs"
                  ? "Top-performing tracks for your selected country, month, and year."
                  : "Compare royalty earnings against stream volume across your available countries."}
              </p>
            </div>
          </div>
          <div className="dot-legend">
            <span>
              <i style={{ background: "#e91e63" }} /> Royalty
            </span>
            <span>
              <i style={{ background: "#1e88e5" }} /> Streams
            </span>
          </div>
        </div>

        {loading && !analytics ? (
          <div className="empty">Loading country breakdown chart...</div>
        ) : chartData.length > 0 ? (
          <ResponsiveContainer width="100%" height={chartMode === "countries" ? 260 : 285}>
            <ComposedChart
              data={chartData}
              margin={{
                top: 10,
                right: 14,
                left: 4,
                bottom: chartMode === "countries" ? 10 : 18,
              }}
            >
              <CartesianGrid stroke="#eceff3" vertical={false} />
              <XAxis
                dataKey="name"
                interval={0}
                angle={chartMode === "countries" ? 0 : -22}
                textAnchor={chartMode === "countries" ? "middle" : "end"}
                height={chartMode === "countries" ? 30 : 56}
                axisLine={false}
                tickLine={false}
                tick={{ fill: "#344767", fontSize: 11 }}
              />
              <YAxis yAxisId="r" axisLine={false} tickLine={false} tick={{ fill: "#7b809a", fontSize: 10.5 }} />
              <YAxis
                yAxisId="s"
                orientation="right"
                axisLine={false}
                tickLine={false}
                tick={{ fill: "#7b809a", fontSize: 10.5 }}
              />
              <Tooltip content={<SimpleChartTooltip />} />
              <Bar
                isAnimationActive={false}
                yAxisId="r"
                dataKey="royalty"
                name="Royalty"
                fill="#e91e63"
                radius={[5, 5, 0, 0]}
                maxBarSize={32}
              />
              <Line
                isAnimationActive={false}
                yAxisId="s"
                type="monotone"
                dataKey="streams"
                name="Streams"
                stroke="#1e88e5"
                strokeWidth={2.5}
                dot={{ r: 3.5, fill: "#1e88e5" }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        ) : (
          <div className="empty">No country records match your current selection.</div>
        )}
      </section>

      {/* Song-wise & Platform-wise Breakdowns for Selected Country -> Month -> Year */}
      <div className="user-tables-split">
        <BreakdownTable
          title={`Song-wise Breakdown — ${selectionLabel}`}
          subtitle="Songs earning streams and royalties for the selected country, month, and year."
          rows={byTrack}
          getRowKey={(r) => `${r.isrc}-${r.song}`}
          searchPlaceholder="Search song or artist..."
          pageSizeDefault={15}
          columns={[
            {
              key: "song",
              label: "Song",
              sortType: "string",
              render: (r) => (
                <div>
                  <b>{r.song}</b>
                  <div className="sub-text">{formatCommaSeparatedNames(r.artists)}</div>
                </div>
              ),
            },
            { key: "album", label: "Album", sortType: "string" },
            {
              key: "streams",
              label: "Streams",
              sortType: "number",
              render: (r) => formatCount(r.streams),
            },
            {
              key: "royaltyScaled",
              label: "Royalty Amount",
              sortType: "bigint",
              render: (r) => (
                <b>{formatScaledDecimal(r.royaltyScaled, { minDecimals: 2, maxDecimals: 6 })}</b>
              ),
            },
            {
              key: "sharePct",
              label: "Share %",
              sortType: "number",
              render: (r) => `${r.sharePct.toFixed(1)}%`,
            },
          ]}
        />

        {byDsp.length > 0 ? (
          <BreakdownTable
            title={`Platform-wise Breakdown — ${selectionLabel}`}
            subtitle="Streaming platforms earning royalties for this country selection."
            rows={byDsp}
            getRowKey={(r) => r.platform}
            searchPlaceholder="Search platform..."
            pageSizeDefault={15}
            columns={[
              {
                key: "platform",
                label: "Platform",
                sortType: "string",
                render: (r) => <b>{r.platform}</b>,
              },
              {
                key: "uniqueTracks",
                label: "Songs",
                sortType: "number",
                render: (r) => formatCount(r.uniqueTracks ?? 0),
              },
              {
                key: "streams",
                label: "Streams",
                sortType: "number",
                render: (r) => formatCount(r.streams),
              },
              {
                key: "royaltyScaled",
                label: "Royalty Amount",
                sortType: "bigint",
                render: (r) => (
                  <b>{formatScaledDecimal(r.royaltyScaled, { minDecimals: 2, maxDecimals: 6 })}</b>
                ),
              },
              {
                key: "sharePct",
                label: "Share %",
                sortType: "number",
                render: (r) => `${r.sharePct.toFixed(1)}%`,
              },
            ]}
          />
        ) : (
          <section className="panel report-panel">
            <div className="tkd-panel-head">
              <div className="tkd-head-left">
                <div className="tkd-icon-badge blue">
                  <Radio size={20} />
                </div>
                <div className="tkd-head-titles">
                  <h2>Platform-wise Breakdown — {selectionLabel}</h2>
                  <p>Streaming platforms earning royalties for this country selection.</p>
                </div>
              </div>
            </div>
            <div className="empty">
              Platform breakdown will appear when `DSP (Platform)` values are populated in the dataset.
            </div>
          </section>
        )}
      </div>

      <BreakdownTable
        title="Country-wise Streams & Royalties"
        subtitle="Select a country pill or dropdown above and click GO to drill down by Month and Year."
        rows={byCountry}
        getRowKey={(r) => r.code}
        searchPlaceholder="Search country..."
        pageSizeDefault={20}
        columns={[
          {
            key: "name",
            label: "Country",
            sortType: "string",
            render: (r) => (
              <span className="country-cell">
                <b>{r.name || r.code}</b>
                <span className="code-pill">{r.code}</span>
              </span>
            ),
          },
          {
            key: "uniqueTracks",
            label: "Songs",
            sortType: "number",
            render: (r) => formatCount(r.uniqueTracks),
          },
          {
            key: "streams",
            label: "Streams",
            sortType: "number",
            render: (r) => formatCount(r.streams),
          },
          {
            key: "royaltyScaled",
            label: "Royalty Amount",
            sortType: "bigint",
            render: (r) => (
              <b>{formatScaledDecimal(r.royaltyScaled, { minDecimals: 2, maxDecimals: 6 })}</b>
            ),
          },
          {
            key: "sharePct",
            label: "Share %",
            sortType: "number",
            render: (r) => `${r.sharePct.toFixed(1)}%`,
          },
        ]}
      />
    </div>
  );
}

const DEFAULT_STMT_FILTERS = {
  artist: "ALL",
  song: "ALL",
  dspPlatform: "ALL",
};

export function DownloadsReportsPage({
  authorizedCount,
  filterOptions,
  onDownloadExcel,
  onDownloadCsv,
  onDownloadPdf,
  exportBusy,
}) {
  const [periodData, setPeriodData] = useState(null);
  const [monthPick, setMonthPick] = useState("");
  const [yearPick, setYearPick] = useState("");

  // Custom filtered statement state (Country removed; Draft vs Applied with GO + CLEAR)
  const [draftStmt, setDraftStmt] = useState(() => ({ ...DEFAULT_STMT_FILTERS }));
  const [appliedStmt, setAppliedStmt] = useState(() => ({ ...DEFAULT_STMT_FILTERS }));
  const [stmtLoading, setStmtLoading] = useState(false);
  const [stmtMatchCount, setStmtMatchCount] = useState(authorizedCount);

  const hasPendingStmtChanges = useMemo(
    () => !areFiltersEqual(draftStmt, appliedStmt),
    [draftStmt, appliedStmt]
  );

  const canClearStmtFilters = useMemo(
    () =>
      hasActiveFilters(draftStmt, DEFAULT_STMT_FILTERS) ||
      hasActiveFilters(appliedStmt, DEFAULT_STMT_FILTERS),
    [draftStmt, appliedStmt]
  );

  useEffect(() => {
    let active = true;
    fetchPeriodAnalytics({ mode: "monthly" })
      .then((res) => {
        if (!active) return;
        setPeriodData(res);
        if (res.availableMonths?.length > 0) {
          setMonthPick(res.availableMonths[res.availableMonths.length - 1].periodKey);
        }
        if (res.availableYears?.length > 0) {
          setYearPick(res.availableYears[res.availableYears.length - 1]);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setStmtLoading(true);
    fetchRoyaltySummary(appliedStmt)
      .then((res) => {
        if (active) setStmtMatchCount(res.matchedCount || 0);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setStmtLoading(false);
      });
    return () => {
      active = false;
    };
  }, [appliedStmt]);

  const handleStmtGo = (e) => {
    if (e?.preventDefault) e.preventDefault();
    if (stmtLoading || !hasPendingStmtChanges) return;
    setAppliedStmt({ ...draftStmt });
  };

  const handleStmtClear = () => {
    setDraftStmt({ ...DEFAULT_STMT_FILTERS });
    setAppliedStmt({ ...DEFAULT_STMT_FILTERS });
  };

  const hasPeriods = Boolean(periodData?.hasReportingPeriod);
  const availableMonths = periodData?.availableMonths || [];
  const availableYears = periodData?.availableYears || [];
  const availablePlatforms = filterOptions?.platforms || [];

  return (
    <div className="user-page-stack">
      <div className="user-downloads-grid">
        {/* Card 1: Full Statement */}
        <section className="panel report-panel download-tile">
          <div className="tkd-panel-head">
            <div className="tkd-head-left">
              <div className="tkd-icon-badge pink">
                <FileSpreadsheet size={21} />
              </div>
              <div className="tkd-head-titles">
                <h2>Full Royalty Statement</h2>
                <p>
                  Download all {formatCount(authorizedCount)} royalty records in your account.
                </p>
              </div>
            </div>
          </div>
          <p className="download-desc">
            Includes complete song, artist, album, country, stream count, and decimal-accurate
            royalty breakdowns.
          </p>
          <div className="download-btn-row">
            <button
              type="button"
              className="primary-btn"
              disabled={authorizedCount === 0 || exportBusy}
              onClick={() => onDownloadExcel({}, "TKD_Full_Royalty_Statement.xlsx")}
            >
              <ArrowDownToLine size={15} /> {exportBusy ? "Preparing..." : "Download Excel (.xlsx)"}
            </button>
            <button
              type="button"
              className="secondary-btn"
              disabled={authorizedCount === 0}
              onClick={() => onDownloadCsv({}, "TKD_Full_Royalty_Statement.csv")}
            >
              <ArrowDownToLine size={15} /> CSV (.csv)
            </button>
            <button
              type="button"
              className="secondary-btn"
              disabled={authorizedCount === 0}
              onClick={() =>
                onDownloadPdf({}, "TKD_Full_Royalty_Summary.pdf", "Full Royalty Statement")
              }
            >
              <FileText size={15} /> PDF Summary
            </button>
          </div>
        </section>

        {/* Card 2: Filtered Royalty Statement (Country filter removed; GO + CLEAR required) */}
        <section className="panel report-panel download-tile">
          <div className="tkd-panel-head">
            <div className="tkd-head-left">
              <div className="tkd-icon-badge blue">
                <SlidersHorizontal size={21} />
              </div>
              <div className="tkd-head-titles">
                <h2>Filtered Royalty Statement</h2>
                <p>
                  Select filters, click GO, and export ({formatCount(stmtMatchCount)} matching
                  records).
                </p>
              </div>
            </div>
          </div>

          <form onSubmit={handleStmtGo} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div className="inline-filter-stack">
              <select
                aria-label="Statement Artist filter"
                value={draftStmt.artist}
                onChange={(e) =>
                  setDraftStmt((prev) => ({ ...prev, artist: e.target.value }))
                }
              >
                <option value="ALL">All Artists</option>
                {(filterOptions?.artists || []).map((a) => (
                  <option key={a} value={a}>
                    {formatCommaSeparatedNames(a)}
                  </option>
                ))}
              </select>

              <select
                aria-label="Statement Song filter"
                value={draftStmt.song}
                onChange={(e) =>
                  setDraftStmt((prev) => ({ ...prev, song: e.target.value }))
                }
              >
                <option value="ALL">All Songs</option>
                {(filterOptions?.songs || []).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>

              {availablePlatforms.length > 0 && (
                <select
                  aria-label="Statement Platform filter"
                  value={draftStmt.dspPlatform}
                  onChange={(e) =>
                    setDraftStmt((prev) => ({ ...prev, dspPlatform: e.target.value }))
                  }
                >
                  <option value="ALL">All Platforms</option>
                  {availablePlatforms.map((plat) => (
                    <option key={plat} value={plat}>
                      {plat}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
              {hasPendingStmtChanges && (
                <span className="pending-filter-badge">Click GO to apply</span>
              )}
              <FilterActionButtons
                compact
                loading={stmtLoading}
                canApply={hasPendingStmtChanges}
                canClear={canClearStmtFilters}
                onClear={handleStmtClear}
              />
            </div>
          </form>

          <div className="download-btn-row">
            <button
              type="button"
              className="primary-btn"
              disabled={stmtMatchCount === 0 || exportBusy || stmtLoading}
              onClick={() => onDownloadExcel(appliedStmt, "TKD_Filtered_Statement.xlsx")}
            >
              <ArrowDownToLine size={15} /> {exportBusy ? "Preparing..." : "Export Filtered Excel"}
            </button>
            <button
              type="button"
              className="secondary-btn"
              disabled={stmtMatchCount === 0 || stmtLoading}
              onClick={() => onDownloadCsv(appliedStmt, "TKD_Filtered_Statement.csv")}
            >
              <ArrowDownToLine size={15} /> Export CSV
            </button>
          </div>
        </section>

        {/* Card 3: Monthly Royalty Report (Only offered if reporting-period data exists) */}
        <section className="panel report-panel download-tile">
          <div className="tkd-panel-head">
            <div className="tkd-head-left">
              <div className="tkd-icon-badge orange">
                <CalendarClock size={21} />
              </div>
              <div className="tkd-head-titles">
                <h2>Monthly Royalty Reports</h2>
                <p>Download breakdown for a specific month.</p>
              </div>
            </div>
          </div>

          {hasPeriods && availableMonths.length > 0 ? (
            <>
              <div className="inline-filter-stack">
                <select
                  aria-label="Select Month for download"
                  value={monthPick}
                  onChange={(e) => setMonthPick(e.target.value)}
                >
                  {availableMonths.map((m) => (
                    <option key={m.periodKey} value={m.periodKey}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="download-btn-row">
                <button
                  type="button"
                  className="primary-btn"
                  disabled={!monthPick || exportBusy}
                  onClick={() =>
                    onDownloadExcel(
                      { royaltyMonth: monthPick },
                      `TKD_Monthly_Report_${monthPick}.xlsx`
                    )
                  }
                >
                  <ArrowDownToLine size={15} /> Download Monthly Excel
                </button>
                <button
                  type="button"
                  className="secondary-btn"
                  disabled={!monthPick}
                  onClick={() =>
                    onDownloadCsv(
                      { royaltyMonth: monthPick },
                      `TKD_Monthly_Report_${monthPick}.csv`
                    )
                  }
                >
                  <ArrowDownToLine size={15} /> Monthly CSV
                </button>
              </div>
            </>
          ) : (
            <div className="data-unavailable-box compact-box">
              <CalendarClock size={18} />
              <b>Monthly downloads unavailable</b>
              <span>
                The currently loaded dataset does not include reporting-month dates (`Royalty Month`).
              </span>
            </div>
          )}
        </section>

        {/* Card 4: Yearly Royalty Report (Only offered if reporting years exist) */}
        <section className="panel report-panel download-tile">
          <div className="tkd-panel-head">
            <div className="tkd-head-left">
              <div className="tkd-icon-badge dark">
                <FileText size={21} />
              </div>
              <div className="tkd-head-titles">
                <h2>Yearly Royalty Reports</h2>
                <p>Annual royalty and stream statements by year.</p>
              </div>
            </div>
          </div>

          {hasPeriods && availableYears.length > 0 ? (
            <>
              <div className="inline-filter-stack">
                <select
                  aria-label="Select Year for download"
                  value={yearPick}
                  onChange={(e) => setYearPick(e.target.value)}
                >
                  {availableYears.map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>
              </div>
              <div className="download-btn-row">
                <button
                  type="button"
                  className="primary-btn"
                  disabled={!yearPick || exportBusy}
                  onClick={() =>
                    onDownloadExcel(
                      { royaltyYear: yearPick },
                      `TKD_Yearly_Report_${yearPick}.xlsx`
                    )
                  }
                >
                  <ArrowDownToLine size={15} /> Download Yearly Excel
                </button>
                <button
                  type="button"
                  className="secondary-btn"
                  disabled={!yearPick}
                  onClick={() =>
                    onDownloadCsv(
                      { royaltyYear: yearPick },
                      `TKD_Yearly_Report_${yearPick}.csv`
                    )
                  }
                >
                  <ArrowDownToLine size={15} /> Yearly CSV
                </button>
              </div>
            </>
          ) : (
            <div className="data-unavailable-box compact-box">
              <CalendarClock size={18} />
              <b>Yearly downloads unavailable</b>
              <span>
                The currently loaded dataset does not include reporting-period dates to summarize by year.
              </span>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
