import { createHash, createHmac, randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";

// --------------------------------------------------------------------------
// Passwords: scrypt with a per-password salt, stored as `scrypt$<salt>$<hash>`.
// --------------------------------------------------------------------------

const KEY_LENGTH = 64;

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_LENGTH, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return `scrypt$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, saltPart, hashPart] = stored.split("$");
  if (scheme !== "scrypt" || !saltPart || !hashPart) return false;
  const expected = Buffer.from(hashPart, "base64url");
  const actual = await derive(password, Buffer.from(saltPart, "base64url"));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/** Constant-time string comparison (hashes first so lengths always match). */
export function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

// --------------------------------------------------------------------------
// Signed tokens for the session cookie: `<base64url(json)>.<base64url(hmac)>`.
// --------------------------------------------------------------------------

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function signToken(data: object, secret: string): string {
  const payload = Buffer.from(JSON.stringify(data)).toString("base64url");
  return `${payload}.${sign(payload, secret)}`;
}

/** Returns the decoded payload, or null if the token is malformed or the signature doesn't match. */
export function verifyToken(token: string, secret: string): unknown {
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined) return null;
  const expected = Buffer.from(sign(payload, secret));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

// --------------------------------------------------------------------------
// One-time tokens and codes (invitation links, email verification codes).
// --------------------------------------------------------------------------

/** 256 bits of randomness, safe to put in a URL. Only its hash is stored. */
export const randomToken = (): string => randomBytes(32).toString("base64url");

export const sha256 = (value: string): string => createHash("sha256").update(value).digest("hex");

/** Six digits, uniformly random. */
export const generateOtp = (): string => String(randomInt(0, 1_000_000)).padStart(6, "0");

/** Keyed hash of a code, bound to the user, so a leaked database can't be used to read pending codes. */
export const hashOtp = (code: string, userId: string, secret: string): string =>
  createHmac("sha256", secret).update(`${userId}:${code}`).digest("hex");

export const hashesEqual = (a: string, b: string): boolean => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
