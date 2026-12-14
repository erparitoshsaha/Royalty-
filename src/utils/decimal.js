/**
 * Decimal-safe fixed-point arithmetic using BigInt (scale 10^12).
 * Prevents IEEE-754 floating-point drift across large sums of small royalties
 * (e.g. 0.00000009, 0.00000151) without inventing rounding or currency symbols.
 */

export const DECIMAL_SCALE = 12;
export const SCALE_FACTOR = 10n ** BigInt(DECIMAL_SCALE);

const NUMERIC_RE = /^([+-])?(?:(\d+)(?:\.(\d*))?|\.(\d+))(?:[eE]([+-]?\d+))?$/;

/**
 * Parses a decimal or scientific-notation numeric string into a scaled BigInt.
 */
export function parseDecimalToScaled(input) {
  const raw = String(input ?? "").trim();
  if (!raw) {
    return { ok: false, error: "Empty numeric value" };
  }
  const match = NUMERIC_RE.exec(raw);
  if (!match) {
    return { ok: false, error: `Invalid decimal number "${raw}"` };
  }

  const sign = match[1] === "-" ? -1n : 1n;
  const intPart = match[2] || "0";
  const fracPart = match[3] ?? match[4] ?? "";
  const exp = match[5] ? parseInt(match[5], 10) : 0;

  if (!Number.isSafeInteger(exp) || Math.abs(exp) > 100) {
    return { ok: false, error: `Exponent out of supported range in "${raw}"` };
  }

  // Combine digits and track decimal position from left
  const digitsRaw = intPart + fracPart;
  const decimalPos = intPart.length + exp;

  let expandedInt = "";
  let expandedFrac = "";

  if (decimalPos <= 0) {
    expandedInt = "0";
    expandedFrac = "0".repeat(Math.abs(decimalPos)) + digitsRaw;
  } else if (decimalPos >= digitsRaw.length) {
    expandedInt = digitsRaw + "0".repeat(decimalPos - digitsRaw.length);
    expandedFrac = "";
  } else {
    expandedInt = digitsRaw.slice(0, decimalPos);
    expandedFrac = digitsRaw.slice(decimalPos);
  }

  expandedInt = expandedInt.replace(/^0+(?=\d)/, "") || "0";

  // Round half-up if precision exceeds DECIMAL_SCALE
  const paddedFrac = expandedFrac.padEnd(DECIMAL_SCALE + 1, "0");
  const keptFrac = paddedFrac.slice(0, DECIMAL_SCALE);
  const nextDigit = Number(paddedFrac[DECIMAL_SCALE] || "0");

  let scaled = BigInt(expandedInt) * SCALE_FACTOR + BigInt(keptFrac);
  if (nextDigit >= 5) {
    scaled += 1n;
  }

  return {
    ok: true,
    scaled: sign * scaled,
    raw,
    canonical: scaledToExactString(sign * scaled),
  };
}

/**
 * Converts a scaled BigInt into a plain ungrouped decimal string with no trailing fractional zeros.
 */
export function scaledToExactString(scaledInput) {
  const scaled = typeof scaledInput === "bigint" ? scaledInput : BigInt(scaledInput || 0);
  const negative = scaled < 0n;
  const abs = negative ? -scaled : scaled;
  const intPart = abs / SCALE_FACTOR;
  const fracPart = (abs % SCALE_FACTOR).toString().padStart(DECIMAL_SCALE, "0").replace(/0+$/, "");
  const prefix = negative && abs !== 0n ? "-" : "";
  return fracPart ? `${prefix}${intPart.toString()}.${fracPart}` : `${prefix}${intPart.toString()}`;
}

/**
 * Formats a scaled BigInt for human-readable UI display without any invented currency symbol.
 */
export function formatScaledDecimal(
  scaledInput,
  { minDecimals = 2, maxDecimals = 8, useGrouping = true } = {}
) {
  const scaled = typeof scaledInput === "bigint" ? scaledInput : BigInt(scaledInput || 0);
  const negative = scaled < 0n;
  let abs = negative ? -scaled : scaled;

  if (maxDecimals < DECIMAL_SCALE) {
    const dropFactor = 10n ** BigInt(DECIMAL_SCALE - maxDecimals);
    const remainder = abs % dropFactor;
    abs = abs - remainder;
    if (remainder * 2n >= dropFactor) {
      abs += dropFactor;
    }
  }

  const intPart = abs / SCALE_FACTOR;
  const rawFrac = (abs % SCALE_FACTOR).toString().padStart(DECIMAL_SCALE, "0");
  const slicedFrac = rawFrac.slice(0, maxDecimals);
  let trimmedFrac = slicedFrac.replace(/0+$/, "");
  if (trimmedFrac.length < minDecimals) {
    trimmedFrac = trimmedFrac.padEnd(minDecimals, "0");
  }

  const intStr = useGrouping
    ? intPart.toLocaleString("en-US")
    : intPart.toString();

  const prefix = negative && abs !== 0n ? "-" : "";
  return trimmedFrac ? `${prefix}${intStr}.${trimmedFrac}` : `${prefix}${intStr}`;
}

export function scaledToNumber(scaledInput) {
  const str = scaledToExactString(scaledInput);
  return Number(str);
}

export function formatCount(value) {
  return Number(value || 0).toLocaleString("en-US");
}

export function percentOfScaled(partInput, totalInput) {
  const part = typeof partInput === "bigint" ? partInput : BigInt(partInput || 0);
  const total = typeof totalInput === "bigint" ? totalInput : BigInt(totalInput || 0);
  if (total <= 0n || part <= 0n) return 0;
  // Basis points * 100 -> 2 decimals
  const scaledPct = Number((part * 10000n) / total) / 100;
  return scaledPct;
}

export function compareScaled(aInput, bInput) {
  const a = typeof aInput === "bigint" ? aInput : BigInt(aInput || 0);
  const b = typeof bInput === "bigint" ? bInput : BigInt(bInput || 0);
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}
