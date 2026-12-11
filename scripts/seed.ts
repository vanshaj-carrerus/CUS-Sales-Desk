import { randomUUID } from "node:crypto";
import { MOCK_EMPLOYEES, MOCK_REPORTS } from "@/data/mockReports";
import { hashPassword } from "@/server/crypto";
import { closeDb, getDb, reportsCollection, usersCollection } from "@/server/db";
import { BLANK_USER, COLLECTIONS, floorNameKey, type FloorDoc, type ReportDoc, type UserDoc } from "@/server/models";
import { setupDatabase } from "@/server/schema";

/**
 * Optional demo data. There is no first admin to create: the owner (OWNER_EMAIL / OWNER_PASSWORD) lives in the
 * environment, signs in without any database setup and invites everyone else from the Users page.
 *
 *   npm run db:seed            creates the collections and indexes (same as db:setup)
 *   npm run db:seed -- --demo  also adds the demo team and ~60 weekdays of generated demo reports
 *
 * --demo needs DEMO_PASSWORD in .env.local. Re-running is safe: existing accounts and reports are left alone,
 * so passwords are never overwritten.
 */

async function main() {
  const withDemo = process.argv.includes("--demo");
  const demoPassword = process.env.DEMO_PASSWORD;
  if (withDemo && (!demoPassword || demoPassword.length < 8)) throw new Error("--demo needs DEMO_PASSWORD (at least 8 characters) in .env.local.");

  const db = await getDb();
  await setupDatabase(db);
  const users = await usersCollection();
  const now = new Date();

  if (!withDemo) return;

  // Everyone is on a floor, so the demo team gets one (created once, found again by name on later runs).
  const floors = db.collection<FloorDoc>(COLLECTIONS.floors);
  const demoFloorName = "Demo Floor";
  await floors.updateOne(
    { nameKey: floorNameKey(demoFloorName) },
    { $setOnInsert: { _id: randomUUID(), name: demoFloorName, nameKey: floorNameKey(demoFloorName), createdAt: now, updatedAt: now } },
    { upsert: true },
  );
  const demoFloor = await floors.findOne({ nameKey: floorNameKey(demoFloorName) });
  if (!demoFloor) throw new Error("Couldn't create the demo floor.");

  let createdEmployees = 0;
  for (const e of MOCK_EMPLOYEES) {
    const doc: UserDoc = {
      ...BLANK_USER,
      _id: e.id,
      // `.invalid` is reserved and can never receive mail: demo accounts can sign in but not be emailed.
      email: `${e.id.replace(/^emp-/, "")}@demo.invalid`,
      name: e.name,
      initials: e.initials,
      color: e.color,
      role: "employee",
      allFloors: false,
      floorIds: [demoFloor._id],
      focus: e.focus,
      status: "active",
      passwordHash: await hashPassword(demoPassword!),
      emailVerifiedAt: now,
      createdAt: now,
      updatedAt: now,
    };
    const result = await users.updateOne({ _id: e.id }, { $setOnInsert: doc }, { upsert: true });
    if (result.upsertedCount) createdEmployees++;
  }
  console.log(`Demo employees: ${createdEmployees} added, ${MOCK_EMPLOYEES.length - createdEmployees} already existed. Sign in as e.g. dhir@demo.invalid.`);

  const reports = await reportsCollection();
  const operations = MOCK_REPORTS.map((r) => {
    const doc = {
      _id: r.id,
      kind: r.kind,
      employeeId: r.employeeId,
      date: r.date,
      metrics: r.metrics,
      submittedAt: new Date(r.submittedAt),
      updatedAt: null,
      updatedBy: null,
    } as ReportDoc;
    return { updateOne: { filter: { _id: r.id }, update: { $setOnInsert: doc }, upsert: true } };
  });
  // Chunked so a large history never builds one oversized request.
  let inserted = 0;
  for (let i = 0; i < operations.length; i += 500) {
    inserted += (await reports.bulkWrite(operations.slice(i, i + 500), { ordered: false })).upsertedCount;
  }
  console.log(`Demo reports: ${inserted} added, ${operations.length - inserted} already existed.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(closeDb);
