import { MongoClient, type Collection, type Db } from "mongodb";
import { DB_NAME, requireEnv } from "./env";
import { COLLECTIONS, type BackgroundDoc, type ExportScheduleDoc, type FloorDoc, type LoginAttemptDoc, type ReportDoc, type UserDoc, type UserSettingsDoc } from "./models";
import { SCHEMA_VERSION, setupDatabase } from "./schema";

/**
 * One client per server process. In dev, hot reloads re-evaluate this module, so the
 * client is parked on `globalThis` to avoid opening a new connection pool every edit.
 * On serverless hosts the same trick lets warm invocations reuse their connection.
 */
const globalForMongo = globalThis as unknown as { mongoClient?: Promise<MongoClient> };

function getClient(): Promise<MongoClient> {
  if (!globalForMongo.mongoClient) {
    const client = new MongoClient(requireEnv("MONGODB_URI"), { maxPoolSize: 10, serverSelectionTimeoutMS: 8000 });
    globalForMongo.mongoClient = client.connect().catch((err) => {
      // Don't cache a failed connection: the next request should try again.
      globalForMongo.mongoClient = undefined;
      throw err;
    });
  }
  return globalForMongo.mongoClient;
}

const globalForSchema = globalThis as unknown as { schemaReady?: Promise<void>; schemaVersion?: number };

/**
 * Collections, validators and indexes are applied once per server process, so a new version of the app
 * that changes the schema just works: no manual `db:setup` step. A failure is logged, not fatal.
 */
export async function getDb(): Promise<Db> {
  const db = (await getClient()).db(DB_NAME);
  // The promise lives on globalThis so hot reloads reuse it; a changed SCHEMA_VERSION (new migration) must not be skipped.
  if (globalForSchema.schemaVersion !== SCHEMA_VERSION) {
    globalForSchema.schemaVersion = SCHEMA_VERSION;
    globalForSchema.schemaReady = undefined;
  }
  globalForSchema.schemaReady ??= setupDatabase(db).catch((err) => {
    globalForSchema.schemaReady = undefined; // try again on the next request
    console.error("[db] couldn't apply the schema (validators/indexes):", err instanceof Error ? err.message : err);
  });
  await globalForSchema.schemaReady;
  return db;
}

export { COLLECTIONS };

export async function usersCollection(): Promise<Collection<UserDoc>> {
  return (await getDb()).collection<UserDoc>(COLLECTIONS.users);
}

export async function floorsCollection(): Promise<Collection<FloorDoc>> {
  return (await getDb()).collection<FloorDoc>(COLLECTIONS.floors);
}

export async function reportsCollection(): Promise<Collection<ReportDoc>> {
  return (await getDb()).collection<ReportDoc>(COLLECTIONS.reports);
}

export async function userSettingsCollection(): Promise<Collection<UserSettingsDoc>> {
  return (await getDb()).collection<UserSettingsDoc>(COLLECTIONS.userSettings);
}

export async function backgroundsCollection(): Promise<Collection<BackgroundDoc>> {
  return (await getDb()).collection<BackgroundDoc>(COLLECTIONS.userBackgrounds);
}

export async function systemSettingsCollection(): Promise<Collection<ExportScheduleDoc>> {
  return (await getDb()).collection<ExportScheduleDoc>(COLLECTIONS.systemSettings);
}

export async function loginAttemptsCollection(): Promise<Collection<LoginAttemptDoc>> {
  return (await getDb()).collection<LoginAttemptDoc>(COLLECTIONS.loginAttempts);
}

/** For scripts: close the pool so the process can exit. */
export async function closeDb(): Promise<void> {
  const pending = globalForMongo.mongoClient;
  globalForMongo.mongoClient = undefined;
  if (pending) await (await pending).close();
}
