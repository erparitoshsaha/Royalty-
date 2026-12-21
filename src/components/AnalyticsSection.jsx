import React, { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  BarChart3,
  FileText,
  Globe2,
  Info,
  Music2,
  PieChart as PieChartIcon,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import BreakdownTable from "./BreakdownTable";
import {
  formatCount,
  formatScaledDecimal,
  percentOfScaled,
  scaledToNumber,
} from "../utils/decimal";

// Reference TKD Chart.js-inspired vibrant palette
const PIE_COLORS = [
  "#36a2eb",
  "#ff6384",
  "#ff9f40",
  "#ffcd56",
  "#4bc0c0",
  "#9966ff",
  "#c9cbcf",
  "#5c6bc0",
  "#ec407a",
  "#26a69a",
  "#7e57c2",
];

function truncateLabel(str, max = 18) {
  const s = String(str ?? "");
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function buildTopPlusOther(items, getLabel, totalScaled, limit = 6) {
  if (items.length <= limit) {
    return items.map((item) => ({
      name: getLabel(item),
      value: item.royaltyNum,
      royaltyScaled: item.royaltyScaled,
      streams: item.streams,
      count: item.count,
      sharePct: item.sharePct,
    }));
  }
  const top = items.slice(0, limit);
  const rest = items.slice(limit);
  let restScaled = 0n;
  let restStreams = 0;
  let restCount = 0;
  for (const r of rest) {
    restScaled += r.royaltyScaled;
    restStreams += r.streams;
    restCount += r.count;
  }
  const result = top.map((item) => ({
    name: getLabel(item),
    value: item.royaltyNum,
    royaltyScaled: item.royaltyScaled,
    streams: item.streams,
    count: item.count,
    sharePct: item.sharePct,
  }));
  if (restScaled > 0n || restCount > 0) {
    result.push({
      name: `Other (${rest.length})`,
      value: scaledToNumber(restScaled),
      royaltyScaled: restScaled,
      streams: restStreams,
      count: restCount,
      sharePct: percentOfScaled(restScaled, totalScaled),
    });
  }
  return result;
}

function TkdPanelHeader({
  title,
  subtitle,
  icon: Icon,
  variant = "blue",
  legends,
  badgeText,
}) {
  return (
    <div className="tkd-panel-head">
      <div className="tkd-head-left">
        <div className={`tkd-icon-badge ${variant}`}>
          <Icon size={22} />
        </div>
        <div className="tkd-head-titles">
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
      </div>
      {legends && legends.length > 0 ? (
        <div className="dot-legend">
          {legends.map((item) => (
            <span key={item.label}>
              <i style={{ background: item.color }} />
              {item.label}
            </span>
          ))}
        </div>
      ) : (
        badgeText && <span className="chart-label">{badgeText}</span>
      )}
    </div>
  );
}

function CustomRoyaltyTooltip({ active, payload, label }) {
  if (!active || !payload || !payload.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;
  const heading = item.fullName || item.song || item.name || label;
  return (
    <div className="chart-tooltip">
      <b>{heading}</b>
      {item.isrc && <div className="tooltip-sub">ISRC: {item.isrc}</div>}
      {item.artists && <div className="tooltip-sub">Artists: {item.artists}</div>}
      {item.royaltyScaled !== undefined && (
        <div>
          Royalty:{" "}
          <b>{formatScaledDecimal(item.royaltyScaled, { minDecimals: 2, maxDecimals: 8 })}</b>
          {item.sharePct !== undefined ? ` (${item.sharePct.toFixed(2)}%)` : ""}
        </div>
      )}
      {item.streams !== undefined && (
        <div>
          Streams: <b>{formatCount(item.streams)}</b>
        </div>
      )}
      {item.count !== undefined && (
        <div>
          Records: <b>{formatCount(item.count)}</b>
        </div>
      )}
    </div>
  );
}

export function OverviewCharts({ analytics }) {
  const countryCombo = useMemo(
    () =>
      analytics.byCountry.slice(0, 10).map((c) => ({
        name: c.code,
        fullName: c.name && c.name !== c.code ? `${c.code} · ${c.name}` : c.code,
        royalty: c.royaltyNum,
        royaltyScaled: c.royaltyScaled,
        streams: c.streams,
        count: c.count,
        sharePct: c.sharePct,
      })),
    [analytics]
  );

  const trackCombo = useMemo(
    () =>
      analytics.byTrack.slice(0, 10).map((t) => ({
        name: truncateLabel(t.song, 13),
        fullName: t.song,
        isrc: t.isrc,
        artists: t.artists,
        royalty: t.royaltyNum,
        royaltyScaled: t.royaltyScaled,
        streams: t.streams,
        count: t.count,
        sharePct: t.sharePct,
      })),
    [analytics]
  );

  const labelPie = useMemo(
    () =>
      buildTopPlusOther(
        analytics.byLabel,
        (l) => l.name,
        analytics.totalRoyaltyScaled,
        7
      ),
    [analytics]
  );

  const productPie = useMemo(
    () =>
      buildTopPlusOther(
        analytics.byProductType,
        (p) => p.code,
        analytics.totalRoyaltyScaled,
        7
      ),
    [analytics]
  );

  const top10ArtistsPie = useMemo(
    () =>
      analytics.byArtist.slice(0, 10).map((a) => ({
        name: a.name,
        value: a.royaltyNum,
        royaltyScaled: a.royaltyScaled,
        streams: a.streams,
        count: a.count,
        sharePct: a.sharePct,
      })),
    [analytics]
  );

  const top10SongsByStreams = useMemo(
    () =>
      [...analytics.byTrack]
        .sort((a, b) => b.streams - a.streams)
        .slice(0, 10)
        .map((t) => ({
          name: truncateLabel(t.song, 18),
          fullName: t.song,
          isrc: t.isrc,
          artists: t.artists,
          streams: t.streams,
          royaltyScaled: t.royaltyScaled,
          count: t.count,
        })),
    [analytics]
  );

  const top10SongsByRoyalty = useMemo(
    () =>
      analytics.byTrack.slice(0, 10).map((t) => ({
        name: truncateLabel(t.song, 18),
        fullName: t.song,
        isrc: t.isrc,
        artists: t.artists,
        royalty: t.royaltyNum,
        royaltyScaled: t.royaltyScaled,
        streams: t.streams,
        count: t.count,
        sharePct: t.sharePct,
      })),
    [analytics]
  );

  const top10ArtistsBar = useMemo(
    () =>
      analytics.byArtist.slice(0, 10).map((a) => ({
        name: truncateLabel(a.name, 16),
        fullName: a.name,
        royalty: a.royaltyNum,
        royaltyScaled: a.royaltyScaled,
        streams: a.streams,
        count: a.count,
        sharePct: a.sharePct,
      })),
    [analytics]
  );

  if (analytics.recordCount === 0) {
    return (
      <div className="panel chart-panel">
        <div className="empty">
          No records match the current filters. Adjust filters or import a dataset to view charts.
        </div>
      </div>
    );
  }

  return (
    <>
      {/* Row 1: Two-column Country & Stream-vs-Royalty analytics (matching TKD "Total Collection" row) */}
      <div className="charts-grid">
        <section className="panel chart-panel">
          <TkdPanelHeader
            title="Country-wise Royalty & Streams"
            subtitle="Top 10 territories · Royalty and Stream insights"
            icon={TrendingUp}
            variant="blue"
            legends={[
              { label: "Royalty", color: "#e91e63" },
              { label: "Streams", color: "#2b2f36" },
            ]}
          />
          <div className="bar-wrap">
            <ResponsiveContainer width="100%" height={240}>
              <ComposedChart data={countryCombo} margin={{ top: 10, right: 12, left: 2, bottom: 8 }}>
                <CartesianGrid stroke="#eceff3" vertical={false} />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: "#7b809a", fontSize: 11 }} />
                <YAxis yAxisId="r" axisLine={false} tickLine={false} tick={{ fill: "#7b809a", fontSize: 10 }} />
                <YAxis yAxisId="s" orientation="right" axisLine={false} tickLine={false} tick={{ fill: "#7b809a", fontSize: 10 }} />
                <Tooltip content={<CustomRoyaltyTooltip />} />
                <Bar isAnimationActive={false} yAxisId="r" dataKey="royalty" name="Royalty" fill="#e91e63" radius={[5, 5, 0, 0]} barSize={22} />
                <Line isAnimationActive={false} yAxisId="s" type="monotone" dataKey="streams" name="Streams" stroke="#2b2f36" strokeWidth={2.5} dot={{ r: 3, fill: "#2b2f36" }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="panel chart-panel">
          <TkdPanelHeader
            title="Stream vs Royalty Comparison"
            subtitle="Top 10 tracks · Streams and Royalty"
            icon={TrendingUp}
            variant="blue"
            legends={[
              { label: "Streams", color: "#fb8c00" },
              { label: "Royalty", color: "#1e88e5" },
            ]}
          />
          <div className="bar-wrap">
            <ResponsiveContainer width="100%" height={240}>
              <ComposedChart data={trackCombo} margin={{ top: 10, right: 12, left: 2, bottom: 26 }}>
                <CartesianGrid stroke="#eceff3" vertical={false} />
                <XAxis
                  dataKey="name"
                  angle={-24}
                  textAnchor="end"
                  interval={0}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "#7b809a", fontSize: 10 }}
                />
                <YAxis yAxisId="s" axisLine={false} tickLine={false} tick={{ fill: "#7b809a", fontSize: 10 }} />
                <YAxis yAxisId="r" orientation="right" axisLine={false} tickLine={false} tick={{ fill: "#7b809a", fontSize: 10 }} />
                <Tooltip content={<CustomRoyaltyTooltip />} />
                <Bar isAnimationActive={false} yAxisId="s" dataKey="streams" name="Streams" fill="#fb8c00" radius={[5, 5, 0, 0]} barSize={20} />
                <Line isAnimationActive={false} yAxisId="r" type="monotone" dataKey="royalty" name="Royalty" stroke="#1e88e5" strokeWidth={2.5} dot={{ r: 3, fill: "#1e88e5" }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Row 2: 3-Column Colorful Pie Charts (matching TKD Screenshot 5) */}
      <div className="charts-grid-3">
        <section className="panel chart-panel">
          <TkdPanelHeader
            title="Label-wise Royalty"
            subtitle={`Top labels (${analytics.byLabel.length} total)`}
            icon={PieChartIcon}
            variant="orange"
          />
          <div className="pie-wrap">
            <ResponsiveContainer width="100%" height={215}>
              <PieChart>
                <Pie
                  data={labelPie}
                  dataKey="value"
                  nameKey="name"
                  outerRadius={88}
                  stroke="#ffffff"
                  strokeWidth={2}
                >
                  {labelPie.map((x, i) => (
                    <Cell key={x.name} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip content={<CustomRoyaltyTooltip />} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="legend-list">
            {labelPie.slice(0, 5).map((x, i) => (
              <div key={x.name}>
                <span>
                  <i style={{ background: PIE_COLORS[i % PIE_COLORS.length] }} />
                  {truncateLabel(x.name, 22)}
                </span>
                <b>
                  {formatScaledDecimal(x.royaltyScaled, { minDecimals: 2, maxDecimals: 3 })}{" "}
                  <small>({x.sharePct.toFixed(1)}%)</small>
                </b>
              </div>
            ))}
          </div>
        </section>

        <section className="panel chart-panel">
          <TkdPanelHeader
            title="Product Type Distribution"
            subtitle={`Source codes verbatim (${analytics.byProductType.length} codes)`}
            icon={PieChartIcon}
            variant="blue"
          />
          <div className="pie-wrap">
            <ResponsiveContainer width="100%" height={215}>
              <PieChart>
                <Pie
                  data={productPie}
                  dataKey="value"
                  nameKey="name"
                  outerRadius={88}
                  stroke="#ffffff"
                  strokeWidth={2}
                >
                  {productPie.map((x, i) => (
                    <Cell key={x.name} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip content={<CustomRoyaltyTooltip />} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="legend-list">
            {productPie.slice(0, 5).map((x, i) => (
              <div key={x.name}>
                <span>
                  <i style={{ background: PIE_COLORS[i % PIE_COLORS.length] }} />
                  {truncateLabel(x.name, 22)}
                </span>
                <b>
                  {formatScaledDecimal(x.royaltyScaled, { minDecimals: 2, maxDecimals: 3 })}{" "}
                  <small>({x.sharePct.toFixed(1)}%)</small>
                </b>
              </div>
            ))}
          </div>
        </section>

        <section className="panel chart-panel">
          <TkdPanelHeader
            title="Top 10 Artists"
            subtitle={`Top ${Math.min(10, analytics.byArtist.length)} of ${analytics.byArtist.length} artists · Royalty share`}
            icon={PieChartIcon}
            variant="pink"
          />
          <div className="pie-wrap">
            <ResponsiveContainer width="100%" height={215}>
              <PieChart>
                <Pie
                  data={top10ArtistsPie}
                  dataKey="value"
                  nameKey="name"
                  outerRadius={88}
                  stroke="#ffffff"
                  strokeWidth={2}
                >
                  {top10ArtistsPie.map((x, i) => (
                    <Cell key={x.name} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip content={<CustomRoyaltyTooltip />} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="legend-list">
            {top10ArtistsPie.slice(0, 5).map((x, i) => (
              <div key={x.name}>
                <span>
                  <i style={{ background: PIE_COLORS[i % PIE_COLORS.length] }} />
                  {truncateLabel(x.name, 22)}
                </span>
                <b>
                  {formatScaledDecimal(x.royaltyScaled, { minDecimals: 2, maxDecimals: 3 })}{" "}
                  <small>({x.sharePct.toFixed(1)}%)</small>
                </b>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Row 3: Top 10 Songs with Streams & Top 10 Songs with Royalty (matching TKD Screenshot 6) */}
      <div className="charts-grid">
        <section className="panel chart-panel">
          <TkdPanelHeader
            title="Top 10 Songs with Streams"
            subtitle="Ranked by raw Stream count"
            icon={Music2}
            variant="orange"
            badgeText={`${analytics.byTrack.length} TRACKS`}
          />
          <div className="bar-wrap">
            <ResponsiveContainer width="100%" height={265}>
              <BarChart
                data={top10SongsByStreams}
                layout="vertical"
                margin={{ top: 6, right: 16, left: 6, bottom: 6 }}
              >
                <CartesianGrid stroke="#eceff3" horizontal={false} />
                <XAxis type="number" axisLine={false} tickLine={false} tick={{ fill: "#7b809a", fontSize: 10 }} />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={126}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "#344767", fontSize: 10.5 }}
                />
                <Tooltip content={<CustomRoyaltyTooltip />} />
                <Bar dataKey="streams" name="Streams" fill="#fb8c00" radius={[0, 5, 5, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="panel chart-panel">
          <TkdPanelHeader
            title="Top 10 Songs with Royalty"
            subtitle="Ranked by raw Royalty (currency unspecified)"
            icon={Music2}
            variant="blue"
            badgeText="TOP 10"
          />
          <div className="bar-wrap">
            <ResponsiveContainer width="100%" height={265}>
              <BarChart
                data={top10SongsByRoyalty}
                layout="vertical"
                margin={{ top: 6, right: 16, left: 6, bottom: 6 }}
              >
                <CartesianGrid stroke="#eceff3" horizontal={false} />
                <XAxis type="number" axisLine={false} tickLine={false} tick={{ fill: "#7b809a", fontSize: 10 }} />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={126}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "#344767", fontSize: 10.5 }}
                />
                <Tooltip content={<CustomRoyaltyTooltip />} />
                <Bar dataKey="royalty" name="Royalty" fill="#1e88e5" radius={[0, 5, 5, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Row 4: Full-width Royalty v/s Artists (matching TKD Screenshot 2) */}
      <section className="panel trend-panel">
        <TkdPanelHeader
          title="Royalty v/s Top 10 Artists"
          subtitle="Analytics Insights · Artist royalty & stream performance"
          icon={Sparkles}
          variant="pink"
          legends={[
            { label: "Royalty", color: "#e91e63" },
            { label: "Streams", color: "#2b2f36" },
          ]}
        />
        <div className="bar-wrap">
          <ResponsiveContainer width="100%" height={255}>
            <ComposedChart data={top10ArtistsBar} margin={{ top: 10, right: 16, left: 6, bottom: 26 }}>
              <CartesianGrid stroke="#eceff3" vertical={false} />
              <XAxis
                dataKey="name"
                angle={-20}
                textAnchor="end"
                interval={0}
                axisLine={false}
                tickLine={false}
                tick={{ fill: "#7b809a", fontSize: 10.5 }}
              />
              <YAxis yAxisId="left" axisLine={false} tickLine={false} tick={{ fill: "#7b809a", fontSize: 10 }} />
              <YAxis yAxisId="right" orientation="right" axisLine={false} tickLine={false} tick={{ fill: "#7b809a", fontSize: 10 }} />
              <Tooltip content={<CustomRoyaltyTooltip />} />
              <Bar isAnimationActive={false} yAxisId="left" dataKey="royalty" name="Royalty (unspecified unit)" fill="#e91e63" radius={[5, 5, 0, 0]} barSize={28} />
              <Line isAnimationActive={false} yAxisId="right" type="monotone" dataKey="streams" name="Streams (count)" stroke="#2b2f36" strokeWidth={2.5} dot={{ r: 3.5, fill: "#2b2f36" }} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </section>

      <ConditionalSourceMetrics analytics={analytics} />
    </>
  );
}

function ConditionalSourceMetrics({ analytics }) {
  const hasDsp = analytics.byDsp.length > 0;
  const hasLangOrGenre =
    analytics.byLanguage.length > 0 ||
    analytics.byGenre.length > 0 ||
    analytics.byMood.length > 0;
  const hasMonth = analytics.byRoyaltyMonth.length > 0;
  const langChartData =
    analytics.byLanguage.length > 0
      ? analytics.byLanguage
      : analytics.byGenre.length > 0
      ? analytics.byGenre
      : analytics.byMood;

  return (
    <div className="charts-grid-3">
      <section className="panel chart-panel">
        <TkdPanelHeader
          title="DSP (Platform) Analytics"
          subtitle="Source `DSP (Platform)` & `DSP ID`"
          icon={PieChartIcon}
          variant="orange"
        />
        {hasDsp ? (
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={analytics.byDsp.slice(0, 10)}>
              <CartesianGrid stroke="#eceff3" vertical={false} />
              <XAxis dataKey="platform" axisLine={false} tickLine={false} tick={{ fontSize: 10.5 }} />
              <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10 }} />
              <Tooltip content={<CustomRoyaltyTooltip />} />
              <Bar dataKey="royaltyNum" fill="#fb8c00" radius={[5, 5, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <div className="data-unavailable-box">
            <Info size={18} />
            <b>Data not available</b>
            <span>
              `DSP (Platform)` and `DSP ID` are empty across all{" "}
              {formatCount(analytics.recordCount)} filtered records.
            </span>
          </div>
        )}
      </section>

      <section className="panel chart-panel">
        <TkdPanelHeader
          title="Language & Genre Analytics"
          subtitle="Source `Language`, `Genre` & `Mood`"
          icon={PieChartIcon}
          variant="blue"
        />
        {hasLangOrGenre ? (
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={langChartData.slice(0, 10)}>
              <CartesianGrid stroke="#eceff3" vertical={false} />
              <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 10.5 }} />
              <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10 }} />
              <Tooltip content={<CustomRoyaltyTooltip />} />
              <Bar dataKey="royaltyNum" fill="#1e88e5" radius={[5, 5, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <div className="data-unavailable-box">
            <Info size={18} />
            <b>Data not available</b>
            <span>
              `Language`, `Genre`, and `Mood` are empty across all{" "}
              {formatCount(analytics.recordCount)} filtered records.
            </span>
          </div>
        )}
      </section>

      <section className="panel chart-panel">
        <TkdPanelHeader
          title="Monthly Royalty"
          subtitle="Source `Royalty Month` & `Release Date`"
          icon={BarChart3}
          variant="dark"
        />
        {hasMonth ? (
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={analytics.byRoyaltyMonth}>
              <CartesianGrid stroke="#eceff3" vertical={false} />
              <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fontSize: 10.5 }} />
              <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10 }} />
              <Tooltip content={<CustomRoyaltyTooltip />} />
              <Bar dataKey="royaltyNum" fill="#2b2f36" radius={[5, 5, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <div className="data-unavailable-box">
            <Info size={18} />
            <b>Data not available</b>
            <span>
              `Royalty Month` and `Release Date` are empty across all{" "}
              {formatCount(analytics.recordCount)} filtered records.
            </span>
          </div>
        )}
      </section>
    </div>
  );
}

export function RoyaltyAnalyticsView({ analytics }) {
  const [subTab, setSubTab] = useState("charts");

  const countryBar = useMemo(
    () =>
      analytics.byCountry.slice(0, 15).map((c) => ({
        name: c.code,
        fullName: `${c.code} · ${c.name}`,
        royalty: c.royaltyNum,
        royaltyScaled: c.royaltyScaled,
        streams: c.streams,
        count: c.count,
        sharePct: c.sharePct,
      })),
    [analytics]
  );

  const labelBar = useMemo(
    () =>
      analytics.byLabel.slice(0, 12).map((l) => ({
        name: truncateLabel(l.name, 16),
        fullName: l.name,
        royalty: l.royaltyNum,
        royaltyScaled: l.royaltyScaled,
        streams: l.streams,
        count: l.count,
        sharePct: l.sharePct,
      })),
    [analytics]
  );

  const productBar = useMemo(
    () =>
      analytics.byProductType.slice(0, 12).map((p) => ({
        name: truncateLabel(p.code, 14),
        fullName: p.code,
        royalty: p.royaltyNum,
        royaltyScaled: p.royaltyScaled,
        streams: p.streams,
        count: p.count,
        sharePct: p.sharePct,
      })),
    [analytics]
  );

  const trackBar = useMemo(
    () =>
      analytics.byTrack.slice(0, 10).map((t) => ({
        name: truncateLabel(t.song, 18),
        fullName: t.song,
        isrc: t.isrc,
        artists: t.artists,
        royalty: t.royaltyNum,
        royaltyScaled: t.royaltyScaled,
        streams: t.streams,
        count: t.count,
        sharePct: t.sharePct,
      })),
    [analytics]
  );

  const artistBar = useMemo(
    () =>
      analytics.byArtist.slice(0, 10).map((a) => {
        const cleanName = a.displayName || a.name;
        return {
          name: truncateLabel(cleanName, 18),
          fullName: cleanName,
          royalty: a.royaltyNum,
          royaltyScaled: a.royaltyScaled,
          streams: a.streams,
          count: a.count,
          sharePct: a.sharePct,
        };
      }),
    [analytics]
  );

  const topStreamTracks = useMemo(
    () =>
      [...analytics.byTrack]
        .sort((a, b) => b.streams - a.streams)
        .slice(0, 12)
        .map((t) => ({
          name: truncateLabel(t.song, 18),
          fullName: t.song,
          isrc: t.isrc,
          streams: t.streams,
          royalty: t.royaltyNum,
          royaltyScaled: t.royaltyScaled,
          count: t.count,
        })),
    [analytics]
  );

  const topStreamCountries = useMemo(
    () =>
      [...analytics.byCountry]
        .sort((a, b) => b.streams - a.streams)
        .slice(0, 12)
        .map((c) => ({
          name: c.code,
          fullName: `${c.code} · ${c.name}`,
          streams: c.streams,
          royalty: c.royaltyNum,
          royaltyScaled: c.royaltyScaled,
          count: c.count,
        })),
    [analytics]
  );

  const royaltyCol = {
    key: "royaltyScaled",
    label: "Total Royalty",
    sortType: "bigint",
    render: (row) => (
      <b>{formatScaledDecimal(row.royaltyScaled, { minDecimals: 2, maxDecimals: 8 })}</b>
    ),
  };

  const shareCol = {
    key: "sharePct",
    label: "Share %",
    sortType: "number",
    render: (row) => `${row.sharePct.toFixed(2)}%`,
  };

  const streamsCol = {
    key: "streams",
    label: "Streams",
    sortType: "number",
    render: (row) => formatCount(row.streams),
  };

  const countCol = {
    key: "count",
    label: "Records",
    sortType: "number",
    render: (row) => formatCount(row.count),
  };

  return (
    <div className="analytics-stack">
      <div className="subtabs">
        <button type="button" className={subTab === "charts" ? "active" : ""} onClick={() => setSubTab("charts")}>
          All Visualizations
        </button>
        <button type="button" className={subTab === "labels" ? "active" : ""} onClick={() => setSubTab("labels")}>
          Labels & User IDs ({analytics.byLabel.length} / {analytics.byUserId.length})
        </button>
        <button type="button" className={subTab === "products" ? "active" : ""} onClick={() => setSubTab("products")}>
          Product Types ({analytics.byProductType.length})
        </button>
        <button type="button" className={subTab === "tracks" ? "active" : ""} onClick={() => setSubTab("tracks")}>
          Tracks & Albums ({analytics.byTrack.length})
        </button>
        <button type="button" className={subTab === "artists" ? "active" : ""} onClick={() => setSubTab("artists")}>
          Artists & Composers ({analytics.byArtist.length})
        </button>
        <button type="button" className={subTab === "streams" ? "active" : ""} onClick={() => setSubTab("streams")}>
          Stream Comparisons & Audit
        </button>
      </div>

      {subTab === "charts" && (
        <>
          <div className="charts-grid">
            <section className="panel chart-panel">
              <TkdPanelHeader
                title="Country-wise Royalty (Top 15)"
                subtitle="Exact source territory codes ranked by total royalty"
                icon={Globe2}
                variant="blue"
                badgeText={`${analytics.byCountry.length} TOTAL`}
              />
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={countryBar} margin={{ top: 10, right: 12, left: 4, bottom: 14 }}>
                  <CartesianGrid stroke="#eceff3" vertical={false} />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: "#344767", fontSize: 11 }} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fill: "#7b809a", fontSize: 10 }} />
                  <Tooltip content={<CustomRoyaltyTooltip />} />
                  <Bar dataKey="royalty" fill="#1e88e5" radius={[5, 5, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </section>

            <section className="panel chart-panel">
              <TkdPanelHeader
                title="Label-wise Royalty (Top 12)"
                subtitle="Ranked by raw royalty total"
                icon={BarChart3}
                variant="orange"
                badgeText={`${analytics.byLabel.length} LABELS`}
              />
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={labelBar} layout="vertical" margin={{ top: 6, right: 16, left: 10, bottom: 6 }}>
                  <CartesianGrid stroke="#eceff3" horizontal={false} />
                  <XAxis type="number" axisLine={false} tickLine={false} tick={{ fill: "#7b809a", fontSize: 10 }} />
                  <YAxis type="category" dataKey="name" width={120} axisLine={false} tickLine={false} tick={{ fill: "#344767", fontSize: 10.5 }} />
                  <Tooltip content={<CustomRoyaltyTooltip />} />
                  <Bar dataKey="royalty" fill="#fb8c00" radius={[0, 5, 5, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </section>
          </div>

          <div className="charts-grid">
            <section className="panel chart-panel">
              <TkdPanelHeader
                title="Product Type-wise Royalty (Top 12)"
                subtitle="Exact Product Type codes preserved without assumed meanings"
                icon={BarChart3}
                variant="dark"
                badgeText={`${analytics.byProductType.length} CODES`}
              />
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={productBar} margin={{ top: 10, right: 12, left: 4, bottom: 28 }}>
                  <CartesianGrid stroke="#eceff3" vertical={false} />
                  <XAxis dataKey="name" angle={-25} textAnchor="end" interval={0} axisLine={false} tickLine={false} tick={{ fill: "#344767", fontSize: 10 }} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fill: "#7b809a", fontSize: 10 }} />
                  <Tooltip content={<CustomRoyaltyTooltip />} />
                  <Bar dataKey="royalty" fill="#2b2f36" radius={[5, 5, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </section>

            <section className="panel chart-panel">
              <TkdPanelHeader
                title="Royalty v/s Top 10 Artists"
                subtitle="Analytics Insights · Grouped by Artists (Singers)"
                icon={Sparkles}
                variant="pink"
                badgeText={`${analytics.byArtist.length} ARTISTS`}
              />
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={artistBar} layout="vertical" margin={{ top: 6, right: 16, left: 10, bottom: 6 }}>
                  <CartesianGrid stroke="#eceff3" horizontal={false} />
                  <XAxis type="number" axisLine={false} tickLine={false} tick={{ fill: "#7b809a", fontSize: 10 }} />
                  <YAxis type="category" dataKey="name" width={125} axisLine={false} tickLine={false} tick={{ fill: "#344767", fontSize: 10.5 }} />
                  <Tooltip content={<CustomRoyaltyTooltip />} />
                  <Bar dataKey="royalty" fill="#e91e63" radius={[0, 5, 5, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </section>
          </div>

          <section className="panel trend-panel">
            <TkdPanelHeader
              title="Royalty v/s Top 10 Songs"
              subtitle="Analytics Insights · Grouped by ISRC and Song title"
              icon={Sparkles}
              variant="dark"
              badgeText={`${analytics.byTrack.length} TRACKS`}
            />
            <ResponsiveContainer width="100%" height={270}>
              <BarChart data={trackBar} margin={{ top: 10, right: 14, left: 6, bottom: 32 }}>
                <CartesianGrid stroke="#eceff3" vertical={false} />
                <XAxis dataKey="name" angle={-22} textAnchor="end" interval={0} axisLine={false} tickLine={false} tick={{ fill: "#344767", fontSize: 10.5 }} />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: "#7b809a", fontSize: 10 }} />
                <Tooltip content={<CustomRoyaltyTooltip />} />
                <Bar dataKey="royalty" fill="#36a2eb" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </section>

          {/* Conditional DSP, Language/Genre, and Monthly Royalty cards (renders real charts or explicit "Data not available") */}
          <ConditionalSourceMetrics analytics={analytics} />
        </>
      )}

      {subTab === "labels" && (
        <div className="analytics-stack">
          <BreakdownTable
            title="Label-wise Royalty Breakdown"
            subtitle="Grouped by source `Label` column. Multiple artists under one label appear comma-separated."
            rows={analytics.byLabel}
            getRowKey={(r) => r.name}
            searchPlaceholder="Search label or artist..."
            columns={[
              { key: "name", label: "Label", sortType: "string", render: (r) => <b>{r.name}</b> },
              {
                key: "artists",
                label: "Artists",
                sortType: "string",
                searchValue: (r) => r.artists || "",
                render: (r) =>
                  r.artists ? (
                    <span className="wrap-cell">{r.artists}</span>
                  ) : (
                    <span className="muted-dash">—</span>
                  ),
              },
              countCol,
              { key: "uniqueTracks", label: "Tracks (ISRC)", sortType: "number", render: (r) => formatCount(r.uniqueTracks) },
              { key: "uniqueCountries", label: "Countries", sortType: "number", render: (r) => formatCount(r.uniqueCountries) },
              streamsCol,
              royaltyCol,
              shareCol,
            ]}
          />

          <BreakdownTable
            title="Account-wise Royalty Breakdown (`User ID`)"
            subtitle="Grouped by `User ID` (subject to confirmed account mapping). Kept distinct from `User` and `Label`."
            rows={analytics.byUserId}
            getRowKey={(r) => r.userId}
            searchPlaceholder="Search User ID..."
            columns={[
              { key: "userId", label: "User ID", sortType: "string", render: (r) => <b>{r.userId}</b> },
              { key: "users", label: "Associated `User` value(s)", sortType: "string" },
              { key: "uniqueLabels", label: "Labels", sortType: "number", render: (r) => formatCount(r.uniqueLabels) },
              { key: "uniqueTracks", label: "Tracks", sortType: "number", render: (r) => formatCount(r.uniqueTracks) },
              countCol,
              streamsCol,
              royaltyCol,
              shareCol,
            ]}
            footnote="Note: `User` (entity name) and `User ID` (account identifier) are never merged or assumed identical."
          />
        </div>
      )}

      {subTab === "products" && (
        <BreakdownTable
          title="Product Type-wise Royalty Breakdown"
          subtitle="All source `Product Type` codes retained verbatim (including A, P, DUO, FAM6, TRIAL-3M, etc.) without invented meanings."
          rows={analytics.byProductType}
          getRowKey={(r) => r.code}
          searchPlaceholder="Search Product Type code..."
          columns={[
            {
              key: "code",
              label: "Product Type Code",
              sortType: "string",
              render: (r) => <span className="type-pill neutral">{r.code}</span>,
            },
            countCol,
            { key: "uniqueTracks", label: "Tracks (ISRC)", sortType: "number", render: (r) => formatCount(r.uniqueTracks) },
            { key: "uniqueCountries", label: "Countries", sortType: "number", render: (r) => formatCount(r.uniqueCountries) },
            streamsCol,
            royaltyCol,
            shareCol,
          ]}
        />
      )}

      {subTab === "tracks" && (
        <div className="analytics-stack">
          <BreakdownTable
            title="Track-wise Royalty Breakdown (`Song` & `ISRC`)"
            subtitle="Grouped by ISRC + Song title with exact decimal royalty sums."
            rows={analytics.byTrack}
            getRowKey={(r) => `${r.isrc}-${r.song}`}
            searchPlaceholder="Search song, ISRC, artist, album..."
            columns={[
              { key: "song", label: "Song", sortType: "string", render: (r) => <b>{r.song}</b> },
              { key: "isrc", label: "ISRC", sortType: "string", render: (r) => <span className="mono-text">{r.isrc}</span> },
              { key: "artists", label: "Artists (Singers)", sortType: "string" },
              { key: "album", label: "Album", sortType: "string" },
              { key: "label", label: "Label", sortType: "string" },
              countCol,
              streamsCol,
              royaltyCol,
              shareCol,
            ]}
          />

          <BreakdownTable
            title="Album-wise Royalty Breakdown"
            subtitle="Grouped by source `Album` column."
            rows={analytics.byAlbum}
            getRowKey={(r) => r.name}
            searchPlaceholder="Search album or artist..."
            columns={[
              { key: "name", label: "Album", sortType: "string", render: (r) => <b>{r.name}</b> },
              { key: "artists", label: "Artist(s)", sortType: "string" },
              { key: "uniqueTracks", label: "Tracks (ISRC)", sortType: "number", render: (r) => formatCount(r.uniqueTracks) },
              countCol,
              streamsCol,
              royaltyCol,
              shareCol,
            ]}
          />
        </div>
      )}

      {subTab === "artists" && (
        <div className="analytics-stack">
          <BreakdownTable
            title="Artist-wise Royalty Breakdown (`Artists (Singers)`)"
            subtitle="Multiple artists appear comma-separated cleanly."
            rows={analytics.byArtist}
            getRowKey={(r) => r.name}
            searchPlaceholder="Search artist..."
            columns={[
              {
                key: "name",
                label: "Artists (Singers)",
                sortType: "string",
                searchValue: (r) => r.displayName || r.name,
                render: (r) => <b>{r.displayName || r.name}</b>,
              },
              { key: "uniqueTracks", label: "Tracks (ISRC)", sortType: "number", render: (r) => formatCount(r.uniqueTracks) },
              { key: "uniqueCountries", label: "Countries", sortType: "number", render: (r) => formatCount(r.uniqueCountries) },
              countCol,
              streamsCol,
              royaltyCol,
              shareCol,
            ]}
          />

          <BreakdownTable
            title="Composer-wise Royalty Breakdown"
            subtitle="Grouped by source `Composer` column."
            rows={analytics.byComposer}
            getRowKey={(r) => r.name}
            searchPlaceholder="Search composer..."
            columns={[
              { key: "name", label: "Composer", sortType: "string", render: (r) => <b>{r.name}</b> },
              { key: "uniqueTracks", label: "Tracks (ISRC)", sortType: "number", render: (r) => formatCount(r.uniqueTracks) },
              countCol,
              streamsCol,
              royaltyCol,
              shareCol,
            ]}
          />
        </div>
      )}

      {subTab === "streams" && (
        <div className="analytics-stack">
          <div className="charts-grid">
            <section className="panel chart-panel">
              <TkdPanelHeader
                title="Stream Count Comparison — Countries"
                subtitle="Stream treated as raw count (business definition pending confirmation)"
                icon={TrendingUp}
                variant="blue"
                legends={[
                  { label: "Streams", color: "#1e88e5" },
                  { label: "Royalty", color: "#e91e63" },
                ]}
              />
              <ResponsiveContainer width="100%" height={260}>
                <ComposedChart data={topStreamCountries} margin={{ top: 10, right: 16, left: 4, bottom: 14 }}>
                  <CartesianGrid stroke="#eceff3" vertical={false} />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 11 }} />
                  <YAxis yAxisId="s" axisLine={false} tickLine={false} tick={{ fill: "#1e88e5", fontSize: 10 }} />
                  <YAxis yAxisId="r" orientation="right" axisLine={false} tickLine={false} tick={{ fill: "#e91e63", fontSize: 10 }} />
                  <Tooltip content={<CustomRoyaltyTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar isAnimationActive={false} yAxisId="s" dataKey="streams" name="Streams (count)" fill="#1e88e5" radius={[5, 5, 0, 0]} />
                  <Line isAnimationActive={false} yAxisId="r" type="monotone" dataKey="royalty" name="Royalty" stroke="#e91e63" strokeWidth={2.5} />
                </ComposedChart>
              </ResponsiveContainer>
            </section>

            <section className="panel chart-panel">
              <TkdPanelHeader
                title="Stream Count Comparison — Top Tracks"
                subtitle="Top 12 tracks ranked by Stream count alongside Royalty"
                icon={TrendingUp}
                variant="orange"
                legends={[
                  { label: "Streams", color: "#fb8c00" },
                  { label: "Royalty", color: "#2b2f36" },
                ]}
              />
              <ResponsiveContainer width="100%" height={260}>
                <ComposedChart data={topStreamTracks} margin={{ top: 10, right: 16, left: 4, bottom: 30 }}>
                  <CartesianGrid stroke="#eceff3" vertical={false} />
                  <XAxis dataKey="name" angle={-22} textAnchor="end" interval={0} axisLine={false} tickLine={false} tick={{ fontSize: 10 }} />
                  <YAxis yAxisId="s" axisLine={false} tickLine={false} tick={{ fill: "#fb8c00", fontSize: 10 }} />
                  <YAxis yAxisId="r" orientation="right" axisLine={false} tickLine={false} tick={{ fill: "#2b2f36", fontSize: 10 }} />
                  <Tooltip content={<CustomRoyaltyTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar isAnimationActive={false} yAxisId="s" dataKey="streams" name="Streams (count)" fill="#fb8c00" radius={[5, 5, 0, 0]} />
                  <Line isAnimationActive={false} yAxisId="r" type="monotone" dataKey="royalty" name="Royalty" stroke="#2b2f36" strokeWidth={2.5} />
                </ComposedChart>
              </ResponsiveContainer>
            </section>
          </div>

          <section className="panel report-panel">
            <TkdPanelHeader
              title="21-Column Source Field Population Audit"
              subtitle={`Reflects exact completeness across ${formatCount(analytics.recordCount)} filtered records.`}
              icon={FileText}
              variant="dark"
            />

            {analytics.upcScientificCount > 0 && (
              <div className="warning-banner" style={{ marginBottom: 14 }}>
                <AlertTriangle size={16} />
                <span>
                  <b>UPC Precision Warning:</b> {formatCount(analytics.upcScientificCount)} records
                  contain scientific notation (e.g. `8.91E+12`), and {formatCount(analytics.upcEmptyCount)} have blank `upc`.
                  Preserved verbatim as text without fabricating digits.
                </span>
              </div>
            )}

            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Source Column</th>
                    <th>Requirement</th>
                    <th>Populated Rows</th>
                    <th>Blank / N/A Rows</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {analytics.columnPopulation.map((c, idx) => (
                    <tr key={c.key}>
                      <td>{idx + 1}</td>
                      <td><b>{c.header}</b></td>
                      <td>{c.required ? "Required" : "Optional"}</td>
                      <td>{formatCount(c.populated)}</td>
                      <td>{formatCount(c.empty)}</td>
                      <td>
                        {c.populated === 0 ? (
                          <span className="status pending">Empty in source (shown as N/A)</span>
                        ) : c.empty > 0 ? (
                          <span className="status pending">Partially populated</span>
                        ) : (
                          <span className="status approved">100% populated</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
