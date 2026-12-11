import { randomUUID } from "node:crypto";
import { MongoServerError, type Db } from "mongodb";
import { CALLING_FIELDS, LEAD_FIELDS } from "@/lib/reportConfig";
import { LIMITS } from "@/lib/appearance";
import { COLLECTIONS, floorNameKey, type FloorDoc } from "./models";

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
    required: ["_id", "email", "name", "initials", "color", "role", "allFloors", "floorIds", "focus", "status", "passwordHash", "sessionVersion", "createdAt", "updatedAt"],
    properties: {
      _id: { bsonType: "string" },
      email: { bsonType: "string", pattern: "^[^\\s@]+@[^\\s@]+$", maxLength: 254 },
      name: { bsonType: "string", minLength: 1, maxLength: 80 },
      initials: { bsonType: "string", minLength: 1, maxLength: 3 },
      color: { bsonType: "string", pattern: "^#[0-9a-fA-F]{6}$" },
      role: { enum: ["admin", "team-leader", "employee"] },
      allFloors: { bsonType: "bool" },
      floorIds: { bsonType: "array", items: { bsonType: "string" } },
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
    allOf: [
      // An active account always has a password.
      {
        anyOf: [
          { properties: { status: { enum: ["invited", "disabled"] } } },
          { properties: { status: { enum: ["active"] }, passwordHash: { bsonType: "string" } } },
        ],
      },
      // Everyone is on at least one floor, unless they have access to all of them.
      { anyOf: [{ properties: { allFloors: { enum: [true] } } }, { properties: { floorIds: { bsonType: "array", minItems: 1 } } }] },
      // Only admins can have every floor.
      { anyOf: [{ properties: { allFloors: { enum: [false] } } }, { properties: { role: { enum: ["admin"] } } }] },
    ],
  },
};

const floorValidator = {
  $jsonSchema: {
    bsonType: "object",
    required: ["_id", "name", "nameKey", "createdAt", "updatedAt"],
    properties: {
      _id: { bsonType: "string" },
      name: { bsonType: "string", minLength: 1, maxLength: 60 },
      nameKey: { bsonType: "string", minLength: 1, maxLength: 60 },
      createdAt: { bsonType: "date" },
      updatedAt: { bsonType: "date" },
    },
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
      orphanFloorIds: { bsonType: "array", items: { bsonType: "string" } },
      date: { bsonType: "string", pattern: DATE_PATTERN },
      submittedAt: { bsonType: "date" },
      updatedAt: { bsonType: ["date", "null"] },
      updatedBy: { bsonType: ["string", "null"] },
    },
    oneOf: [
      { properties: { kind: { enum: ["calling"] }, metrics: metricsSchema(CALLING_FIELDS, ["pendingPayments"]) } },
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

const systemSettingsValidator = {
  $jsonSchema: {
    bsonType: "object",
    required: ["_id", "updatedAt"],
    properties: {
      _id: { bsonType: "string" },
      enabled: { bsonType: "bool" },
      frequency: { enum: ["daily", "weekly", "monthly"] },
      datasets: { bsonType: "array", items: { enum: ["floors", "employees", "calling", "lead_generation"] } },
      reportRange: { enum: ["period", "all"] },
      lastRunDate: nullable("string"),
      lastRunAt: nullable("date"),
      lastSent: { bsonType: ["int", "long", "double"], minimum: 0 },
      lastFailed: { bsonType: ["int", "long", "double"], minimum: 0 },
      updatedAt: { bsonType: "date" },
      updatedBy: nullable("string"),
    },
  },
};

async function ensureCollection(db: Db, name: string, validator: object) {
  const exists = (await db.listCollections({ name }, { nameOnly: true }).toArray()).length > 0;
  if (exists) await db.command({ collMod: name, validator, validationLevel: "strict", validationAction: "error" });
  else await db.createCollection(name, { validator, validationLevel: "strict", validationAction: "error" });
}

/**
 * Accounts that predate floors get one, so the stricter validator below accepts them: admins keep seeing everything
 * (all floors), everyone else lands on the first floor, created as "Main Floor" if there is none yet. Does nothing
 * once every account has its floors, so it is safe to run on every start and from several processes at once.
 */
async function migrateToFloors(db: Db): Promise<void> {
  const users = db.collection(COLLECTIONS.users);
  const missing = { floorIds: { $exists: false } };
  if ((await users.countDocuments(missing, { limit: 1 })) === 0) return;

  await users.updateMany({ ...missing, role: "admin" }, { $set: { allFloors: true, floorIds: [] } });
  if ((await users.countDocuments(missing, { limit: 1 })) === 0) return;

  const floors = db.collection<FloorDoc>(COLLECTIONS.floors);
  let floor = await floors.find().sort({ createdAt: 1 }).limit(1).next();
  if (!floor) {
    const now = new Date();
    const doc: FloorDoc = { _id: randomUUID(), name: "Main Floor", nameKey: floorNameKey("Main Floor"), createdAt: now, updatedAt: now };
    try {
      await floors.insertOne(doc);
      floor = doc;
    } catch (err) {
      // Another process created the first floor at the same moment: use theirs.
      if (!(err instanceof MongoServerError && err.code === 11000)) throw err;
      floor = await floors.findOne({ nameKey: doc.nameKey });
    }
  }
  if (!floor) throw new Error("couldn't find or create a floor to move existing accounts onto");
  await users.updateMany(missing, { $set: { allFloors: false, floorIds: [floor._id] } });
}

/** Bump when setupDatabase gains a step (validator, index, migration) so a running dev server re-applies it. */
export const SCHEMA_VERSION = 4;

export async function setupDatabase(db: Db): Promise<void> {
  await ensureCollection(db, COLLECTIONS.floors, floorValidator);
  await db.collection(COLLECTIONS.floors).createIndex({ nameKey: 1 }, { unique: true, name: "floor_name_unique" });
  // Before the users validator below starts requiring floors.
  await migrateToFloors(db);

  await ensureCollection(db, COLLECTIONS.users, userValidator);
  await ensureCollection(db, COLLECTIONS.reports, reportValidator);
  await ensureCollection(db, COLLECTIONS.userSettings, settingsValidator);
  await ensureCollection(db, COLLECTIONS.userBackgrounds, backgroundValidator);
  await ensureCollection(db, COLLECTIONS.systemSettings, systemSettingsValidator);
  // A person's images, newest first.
  await db.collection(COLLECTIONS.userBackgrounds).createIndex({ userId: 1, createdAt: -1 }, { name: "user_created" });

  const users = db.collection(COLLECTIONS.users);
  // Email is the login: one account per address (stored lower-cased).
  await users.createIndex({ email: 1 }, { unique: true, name: "email_unique" });
  // "Who is on this floor?": scoping the people lists and reports.
  await users.createIndex({ floorIds: 1 }, { name: "floor_ids" });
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
