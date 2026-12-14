import crypto from "node:crypto";

export const SESSION_COOKIE_NAME = "tkd_session";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

export function hashPassword(password) {
  const pw = String(password || "");
  if (pw.length < 6) {
    throw new Error("Password must be at least 6 characters.");
  }
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(pw, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || typeof storedHash !== "string") return false;
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hashHex] = parts;
  if (!salt || !hashHex) return false;
  try {
    const derived = crypto.scryptSync(String(password ?? ""), salt, 64);
    const expected = Buffer.from(hashHex, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function signSessionToken(payload, secret, ttlMs = SESSION_TTL_MS) {
  const sid = crypto.randomUUID();
  const body = {
    sid,
    userId: payload.userId,
    iat: Date.now(),
    exp: Date.now() + ttlMs,
  };
  const encoded = Buffer.from(JSON.stringify(body), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", secret)
    .update(encoded)
    .digest("base64url");
  return { token: `${encoded}.${sig}`, sid, exp: body.exp };
}

export function verifySessionToken(token, secret) {
  if (!token || typeof token !== "string" || !secret) return null;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return null;
  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(encoded)
    .digest("base64url");

  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (!parsed || !parsed.userId || !parsed.exp || parsed.exp <= Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader || typeof cookieHeader !== "string") return out;
  for (const part of cookieHeader.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

function isHttpsRequest(req) {
  if (!req?.headers) return Boolean(process.env.VERCEL);
  const proto = String(req.headers["x-forwarded-proto"] || "").toLowerCase();
  return proto.includes("https") || Boolean(req.socket?.encrypted);
}

export function setSessionCookie(res, token, req) {
  const secureFlag = isHttpsRequest(req) ? "; Secure" : "";
  const cookie = `${SESSION_COOKIE_NAME}=${encodeURIComponent(
    token
  )}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}${secureFlag}`;
  res.setHeader("Set-Cookie", cookie);
}

export function clearSessionCookie(res, req) {
  const secureFlag = isHttpsRequest(req) ? "; Secure" : "";
  res.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag}`
  );
}

export function sanitizeUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    mobile: user.mobile || "",
    displayName: user.displayName,
    role: user.role,
    status: user.status,
    accountType: user.accountType || "DEV_TEST_ACCOUNT",
    isDevAccount: Boolean(user.isDevAccount),
    mappedUserIds: Array.isArray(user.mappedUserIds) ? [...user.mappedUserIds] : [],
    notes: user.notes || "",
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}
