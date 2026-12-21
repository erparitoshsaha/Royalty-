import React, { useEffect, useState } from "react";
import {
  ArrowDownToLine,
  CalendarClock,
  Disc3,
  FileSpreadsheet,
  FileText,
  Globe2,
  Music2,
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
import { getCountryDisplayName } from "../../schema/metadataSchema";
import { fetchPeriodAnalytics, fetchRoyaltySummary } from "../../utils/apiClient";
import { formatCount, formatScaledDecimal } from "../../utils/decimal";
import { formatCommaSeparatedNames } from "../../utils/analytics";
import { SimpleChartTooltip, SimpleStatCard } from "./UserShared";

export function SongsAndAlbumsPage({ filterOptions }) {
  const [viewMode, setViewMode] = useState("songs");
  const [searchQuery, setSearchQuery] = useState("");
  const [artist, setArtist] = useState("ALL");
  const [album, setAlbum] = useState("ALL");
  const [productType, setProductType] = useState("ALL");

  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setErrorMsg("");
      try {
        const res = await fetchRoyaltySummary({
          artist,
          album,
          productType,
          q: searchQuery,
        });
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
  }, [artist, album, productType, searchQuery]);

  const resetFilters = () => {
    setSearchQuery("");
    setArtist("ALL");
    setAlbum("ALL");
    setProductType("ALL");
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

      {/* Catalogue Search & Filters */}
      <div className="filter-bar">
        <div className="filter-title">
          <SlidersHorizontal size={15} />
          <span>Filter Music</span>
        </div>

        <div className="filter-search">
          <Search size={14} />
          <input
            aria-label="Search songs or albums"
            placeholder="Search song, artist, or album..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <select
          aria-label="Filter by Artist"
          value={artist}
          onChange={(e) => setArtist(e.target.value)}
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
          value={album}
          onChange={(e) => setAlbum(e.target.value)}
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
          value={productType}
          onChange={(e) => setProductType(e.target.value)}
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

        <button type="button" className="reset-btn" onClick={resetFilters}>
          Reset
        </button>
      </div>

      {errorMsg && <div className="warning-banner">{errorMsg}</div>}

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

export function CountriesPage({ filterOptions }) {
  const [country, setCountry] = useState("ALL");
  const [monthNum, setMonthNum] = useState("ALL");
  const [royaltyYear, setRoyaltyYear] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [analytics, setAnalytics] = useState(null);
  const [scopedOptions, setScopedOptions] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setErrorMsg("");
      try {
        const res = await fetchRoyaltySummary({
          country,
          monthNum,
          royaltyYear,
          q: searchQuery,
        });
        if (!active) return;
        setAnalytics(res.analytics);
        setScopedOptions(res.scopedOptions || null);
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
  }, [country, monthNum, royaltyYear, searchQuery]);

  const availableCountries = filterOptions?.countries || [];
  const availableMonths =
    country !== "ALL"
      ? scopedOptions?.countryMonths || []
      : [];
  const availableYears =
    country !== "ALL"
      ? scopedOptions?.countryYears || []
      : [];

  // Default to latest single year once a country is selected (never leave "All Years" ambiguous)
  useEffect(() => {
    if (country !== "ALL" && availableYears.length > 0) {
      if (royaltyYear === "ALL" || !availableYears.includes(royaltyYear)) {
        setRoyaltyYear(availableYears[availableYears.length - 1]);
      }
    } else if (royaltyYear !== "ALL") {
      setRoyaltyYear("ALL");
    }
  }, [country, royaltyYear, availableYears]);

  const handleCountryChange = (nextCountry) => {
    setCountry(nextCountry);
    setMonthNum("ALL");
    setRoyaltyYear("ALL");
  };

  const handleMonthChange = (nextMonth) => {
    setMonthNum(nextMonth);
    setRoyaltyYear("ALL");
  };

  const byCountry = analytics?.byCountry || [];
  const byTrack = analytics?.byTrack || [];
  const byRoyaltyMonth = analytics?.byRoyaltyMonth || [];
  const topByRoyalty = byCountry[0];

  const selectedCountryName =
    country !== "ALL" ? getCountryDisplayName(country) || country : "All Countries";
  const selectedMonthLabel =
    monthNum !== "ALL"
      ? availableMonths.find((m) => m.value === monthNum)?.label || `Month ${monthNum}`
      : "";
  const selectionLabel = [
    selectedCountryName,
    selectedMonthLabel || null,
    royaltyYear !== "ALL" ? royaltyYear : null,
  ]
    .filter(Boolean)
    .join(" · ");

  // Chart data: when a specific country is chosen, plot monthly trend (if present) or top songs in that country; otherwise compare countries
  const chartMode =
    country !== "ALL"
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
      {/* Guided Country -> Month -> Year Selection Controls */}
      <div className="panel report-controls-card">
        <div className="report-controls-left" style={{ flexWrap: "wrap", width: "100%" }}>
          <div className="control-group">
            <label htmlFor="country-step-select">1. Select Country</label>
            <select
              id="country-step-select"
              aria-label="1. Select Country"
              value={country}
              onChange={(e) => handleCountryChange(e.target.value)}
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
              value={monthNum}
              disabled={country === "ALL" || availableMonths.length === 0}
              onChange={(e) => handleMonthChange(e.target.value)}
            >
              <option value="ALL">
                {country === "ALL"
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
                country !== "ALL" && availableYears.includes(royaltyYear)
                  ? royaltyYear
                  : availableYears[availableYears.length - 1] || "ALL"
              }
              disabled={country === "ALL" || availableYears.length === 0}
              onChange={(e) => setRoyaltyYear(e.target.value)}
            >
              {country === "ALL" || availableYears.length === 0 ? (
                <option value="ALL">
                  {country === "ALL"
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
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          </div>

          <button
            type="button"
            className="reset-btn"
            onClick={() => {
              setCountry("ALL");
              setMonthNum("ALL");
              setRoyaltyYear("ALL");
              setSearchQuery("");
            }}
          >
            Reset
          </button>
        </div>

        {/* Clickable Country Chips showing available markets */}
        {availableCountries.length > 0 && (
          <div className="chip-wrap" style={{ width: "100%", marginTop: 10 }}>
            <button
              type="button"
              className={`type-pill ${country === "ALL" ? "active-chip" : "neutral"}`}
              style={{ cursor: "pointer", border: "none" }}
              onClick={() => handleCountryChange("ALL")}
            >
              All Countries ({availableCountries.length})
            </button>
            {availableCountries.map((c) => {
              const region = getCountryDisplayName(c);
              return (
                <button
                  key={c}
                  type="button"
                  className={`type-pill ${country === c ? "active-chip" : "neutral"}`}
                  style={{ cursor: "pointer", border: "none" }}
                  onClick={() => handleCountryChange(c)}
                >
                  {region && region !== c ? `${region} (${c})` : c}
                </button>
              );
            })}
          </div>
        )}
      </div>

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
          title={country === "ALL" ? "Countries Reached" : "Songs in Selection"}
          value={formatCount(country === "ALL" ? byCountry.length : byTrack.length)}
          icon={Globe2}
          variant="blue"
          subtitle={
            country === "ALL"
              ? topByRoyalty
                ? `Top market: ${topByRoyalty.name || topByRoyalty.code} (${topByRoyalty.sharePct.toFixed(1)}%)`
                : "Markets in your account"
              : `${byCountry[0] ? `${byCountry[0].name || byCountry[0].code}` : selectedCountryName} track count`
          }
        />
      </div>

      {errorMsg && <div className="warning-banner">{errorMsg}</div>}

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

      {/* Song-wise Breakdown for Selected Country -> Month -> Year */}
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

      <BreakdownTable
        title="Country-wise Streams & Royalties"
        subtitle="Click any country row or pill above to drill down by Month and Year."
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

  // Custom filtered statement state
  const [stmtCountry, setStmtCountry] = useState("ALL");
  const [stmtSong, setStmtSong] = useState("ALL");
  const [stmtArtist, setStmtArtist] = useState("ALL");
  const [stmtPlatform, setStmtPlatform] = useState("ALL");
  const [stmtMatchCount, setStmtMatchCount] = useState(authorizedCount);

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
    fetchRoyaltySummary({
      country: stmtCountry,
      song: stmtSong,
      artist: stmtArtist,
      dspPlatform: stmtPlatform,
    })
      .then((res) => {
        if (active) setStmtMatchCount(res.matchedCount || 0);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [stmtCountry, stmtSong, stmtArtist, stmtPlatform]);

  const stmtFilters = {
    country: stmtCountry,
    song: stmtSong,
    artist: stmtArtist,
    dspPlatform: stmtPlatform,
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

        {/* Card 2: Filtered Royalty Statement */}
        <section className="panel report-panel download-tile">
          <div className="tkd-panel-head">
            <div className="tkd-head-left">
              <div className="tkd-icon-badge blue">
                <SlidersHorizontal size={21} />
              </div>
              <div className="tkd-head-titles">
                <h2>Filtered Royalty Statement</h2>
                <p>Choose specific filters before exporting ({formatCount(stmtMatchCount)} records).</p>
              </div>
            </div>
          </div>

          <div className="inline-filter-stack">
            <select
              aria-label="Statement Country filter"
              value={stmtCountry}
              onChange={(e) => setStmtCountry(e.target.value)}
            >
              <option value="ALL">All Countries</option>
              {(filterOptions?.countries || []).map((c) => (
                <option key={c} value={c}>
                  {getCountryDisplayName(c)} ({c})
                </option>
              ))}
            </select>

            <select
              aria-label="Statement Artist filter"
              value={stmtArtist}
              onChange={(e) => setStmtArtist(e.target.value)}
            >
              <option value="ALL">All Artists</option>
              {(filterOptions?.artists || []).map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>

            <select
              aria-label="Statement Song filter"
              value={stmtSong}
              onChange={(e) => setStmtSong(e.target.value)}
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
                value={stmtPlatform}
                onChange={(e) => setStmtPlatform(e.target.value)}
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

          <div className="download-btn-row">
            <button
              type="button"
              className="primary-btn"
              disabled={stmtMatchCount === 0 || exportBusy}
              onClick={() => onDownloadExcel(stmtFilters, "TKD_Filtered_Statement.xlsx")}
            >
              <ArrowDownToLine size={15} /> {exportBusy ? "Preparing..." : "Export Filtered Excel"}
            </button>
            <button
              type="button"
              className="secondary-btn"
              disabled={stmtMatchCount === 0}
              onClick={() => onDownloadCsv(stmtFilters, "TKD_Filtered_Statement.csv")}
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
