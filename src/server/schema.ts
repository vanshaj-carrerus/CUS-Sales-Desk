import type { Db } from "mongodb";
import { CALLING_FIELDS, LEAD_FIELDS } from "@/lib/reportConfig";
import { LIMITS } from "@/lib/appearance";
import { COLLECTIONS } from "./models";

/**
 * Database-level schema: `$jsonSchema` validators plus indexes.
 *
 * The API validates every request with zod first, so these are the last line of
 * defence: even a bad script or a hand edit in Atlas can't store a negative count
 * or a report of an unknown kind. Run with `npm run db:setup` (safe to repeat).
 */

const int = (max: number) => ({ bsonType: ["int", "long", "double"], minimum: 0, maximum: max });

/** `optional` keys may be absent: reports saved before a field existed don't have it. */
const metricsSchema = (fields: ReadonlyArray<{ key: string; max: number }>, optional: string[] = []) => ({
  bsonType: "object",
  required: fields.map((f) => f.key).filter((k) => !optional.includes(k)),
  additionalProperties: false,
  properties: Object.fromEntries(fields.map((f) => [f.key, int(f.max)])),
});

const DATE_PATTERN = "^\\d{4}-\\d{2}-\\d{2}$";

const nullable = (type: string) => ({ bsonType: [type, "null"] });

const userValidator = {
  $jsonSchema: {
    bsonType: "object",
    required: ["_id", "email", "name", "initials", "color", "role", "focus", "status", "passwordHash", "sessionVersion", "createdAt", "updatedAt"],
    properties: {
      _id: { bsonType: "string" },
      email: { bsonType: "string", pattern: "^[^\\s@]+@[^\\s@]+$", maxLength: 254 },
      name: { bsonType: "string", minLength: 1, maxLength: 80 },
      initials: { bsonType: "string", minLength: 1, maxLength: 3 },
      color: { bsonType: "string", pattern: "^#[0-9a-fA-F]{6}$" },
      role: { enum: ["admin", "employee"] },
      focus: { enum: ["calling", "lead_generation", null] },
      status: { enum: ["invited", "active", "disabled"] },
      passwordHash: nullable("string"),
      pendingPasswordHash: nullable("string"),
      emailVerifiedAt: nullable("date"),
      sessionVersion: { bsonType: ["int", "long", "double"], minimum: 0 },
      inviteTokenHash: nullable("string"),
      inviteExpiresAt: nullable("date"),
      otpHash: nullable("string"),
      otpExpiresAt: nullable("date"),
      otpAttempts: { bsonType: ["int", "long", "double"], minimum: 0 },
      otpSentAt: nullable("date"),
      invitedBy: nullable("string"),
      lastLoginAt: nullable("date"),
      createdAt: { bsonType: "date" },
      updatedAt: { bsonType: "date" },
    },
    // An active account always has a password.
    anyOf: [
      { properties: { status: { enum: ["invited", "disabled"] } } },
      { properties: { status: { enum: ["active"] }, passwordHash: { bsonType: "string" } } },
    ],
  },
};

const reportValidator = {
  $jsonSchema: {
    bsonType: "object",
    required: ["_id", "kind", "employeeId", "date", "metrics", "submittedAt", "updatedAt", "updatedBy"],
    properties: {
      _id: { bsonType: "string" },
      kind: { enum: ["calling", "lead_generation"] },
      employeeId: { bsonType: "string" },
      employeeName: { bsonType: "string", maxLength: 80 },
      date: { bsonType: "string", pattern: DATE_PATTERN },
      submittedAt: { bsonType: "date" },
      updatedAt: { bsonType: ["date", "null"] },
      updatedBy: { bsonType: ["string", "null"] },
    },
    oneOf: [
      { properties: { kind: { enum: ["calling"] }, metrics: metricsSchema(CALLING_FIELDS) } },
      { properties: { kind: { enum: ["lead_generation"] }, metrics: metricsSchema(LEAD_FIELDS, ["totalGeneration"]) } },
    ],
  },
};

const settingsValidator = {
  $jsonSchema: {
    bsonType: "object",
    required: ["_id", "settings", "updatedAt"],
    properties: { _id: { bsonType: "string" }, settings: { bsonType: "object" }, tourSeenAt: nullable("date"), updatedAt: { bsonType: "date" } },
  },
};

const backgroundValidator = {
  $jsonSchema: {
    bsonType: "object",
    required: ["_id", "userId", "name", "mime", "size", "data", "createdAt"],
    properties: {
      _id: { bsonType: "string" },
      userId: { bsonType: "string" },
      name: { bsonType: "string", maxLength: 120 },
      mime: { enum: ["image/jpeg", "image/png", "image/webp"] },
      size: { bsonType: ["int", "long", "double"], minimum: 1, maximum: LIMITS.maxImageBytes },
      data: { bsonType: "binData" },
      createdAt: { bsonType: "date" },
    },
  },
};

async function ensureCollection(db: Db, name: string, validator: object) {
  const exists = (await db.listCollections({ name }, { nameOnly: true }).toArray()).length > 0;
  if (exists) await db.command({ collMod: name, validator, validationLevel: "strict", validationAction: "error" });
  else await db.createCollection(name, { validator, validationLevel: "strict", validationAction: "error" });
}

export async function setupDatabase(db: Db): Promise<void> {
  await ensureCollection(db, COLLECTIONS.users, userValidator);
  await ensureCollection(db, COLLECTIONS.reports, reportValidator);
  await ensureCollection(db, COLLECTIONS.userSettings, settingsValidator);
  await ensureCollection(db, COLLECTIONS.userBackgrounds, backgroundValidator);
  // A person's images, newest first.
  await db.collection(COLLECTIONS.userBackgrounds).createIndex({ userId: 1, createdAt: -1 }, { name: "user_created" });

  const users = db.collection(COLLECTIONS.users);
  // Email is the login: one account per address (stored lower-cased).
  await users.createIndex({ email: 1 }, { unique: true, name: "email_unique" });
  // Looking up an invitation by the hash of the token in the emailed link.
  await users.createIndex(
    { inviteTokenHash: 1 },
    { unique: true, partialFilterExpression: { inviteTokenHash: { $type: "string" } }, name: "invite_token" },
  );

  const reports = db.collection(COLLECTIONS.reports);
  // Admin list / dashboard: newest first, optionally narrowed by kind.
  await reports.createIndex({ date: -1, kind: 1 }, { name: "date_kind" });
  // An employee's own history, and per-employee filters.
  await reports.createIndex({ employeeId: 1, date: -1 }, { name: "employee_date" });

  // Failed-login counters clean themselves up.
  await db
    .collection(COLLECTIONS.loginAttempts)
    .createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: "expires_ttl" });
}
