import React from "react";
import { Loader2, Play, RotateCcw } from "lucide-react";

/**
 * Normalizes and validates draft filter/search criteria before applying.
 * Returns { valid, filters, error }.
 */
export function validateFilterDraft(draft = {}) {
  const normalized = {};
  for (const [key, val] of Object.entries(draft)) {
    if (key === "q") {
      const trimmed = String(val ?? "").trim();
      if (trimmed.length > 200) {
        return {
          valid: false,
          filters: normalized,
          error: "Search query must be 200 characters or fewer.",
        };
      }
      normalized.q = trimmed;
    } else if (typeof val === "boolean") {
      normalized[key] = val;
    } else {
      normalized[key] = val === undefined || val === null || val === "" ? "ALL" : String(val);
    }
  }
  return { valid: true, filters: normalized, error: "" };
}

/**
 * Compares two filter objects cleanly (normalizing search whitespace).
 */
export function areFiltersEqual(a = {}, b = {}) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) {
    const va = key === "q" ? String(a[key] ?? "").trim() : String(a[key] ?? "ALL");
    const vb = key === "q" ? String(b[key] ?? "").trim() : String(b[key] ?? "ALL");
    if (va !== vb) return false;
  }
  return true;
}

/**
 * Returns true if any filter differs from the baseline defaults.
 */
export function hasActiveFilters(filters = {}, defaults = {}) {
  for (const [key, val] of Object.entries(filters)) {
    if (key === "includeCountryInSearch") continue;
    const defVal =
      defaults[key] !== undefined ? defaults[key] : key === "q" ? "" : "ALL";
    const curNorm = key === "q" ? String(val ?? "").trim() : String(val ?? "ALL");
    const defNorm = key === "q" ? String(defVal ?? "").trim() : String(defVal ?? "ALL");
    if (curNorm !== defNorm) return true;
  }
  return false;
}

/**
 * Shared GO + CLEAR control pair for every search and filter panel.
 * GO sits inside its parent <form> so Enter triggers it automatically.
 */
export default function FilterActionButtons({
  canApply = true,
  canClear = false,
  loading = false,
  onClear,
  showClear = true,
  compact = false,
  goLabel = "GO",
  clearLabel = "CLEAR",
}) {
  return (
    <div className={`filter-actions ${compact ? "compact" : ""}`}>
      <button
        type="submit"
        className={`primary-btn go-btn ${compact ? "compact" : ""}`}
        disabled={loading || !canApply}
        aria-label={goLabel}
      >
        {loading ? (
          <>
            <Loader2 size={compact ? 12 : 14} className="spin" /> Applying...
          </>
        ) : (
          <>
            <Play size={compact ? 11 : 12} fill="currentColor" /> {goLabel}
          </>
        )}
      </button>
      {showClear && (
        <button
          type="button"
          className={`secondary-btn clear-btn ${compact ? "compact" : ""}`}
          disabled={loading || !canClear}
          onClick={onClear}
          aria-label={clearLabel}
        >
          <RotateCcw size={compact ? 12 : 13} /> {clearLabel}
        </button>
      )}
    </div>
  );
}
