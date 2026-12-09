import { MOCK_EMPLOYEES, MOCK_REPORTS } from "@/data/mockReports";
import { hashPassword } from "@/server/crypto";
import { closeDb, getDb, reportsCollection, usersCollection } from "@/server/db";
import { BLANK_USER, type ReportDoc, type UserDoc } from "@/server/models";
import { setupDatabase } from "@/server/schema";
import { randomUUID } from "node:crypto";

/**
 * Creates the first admin, which is the one account that can't be invited because nobody exists yet to invite them.
 * After that, sign in and add everyone else from the Users page.
 *
 *   npm run db:seed            first admin only (what you want in production)
 *   npm run db:seed -- --demo  also adds the demo team and ~60 weekdays of generated demo reports
 *
 * Needs ADMIN_EMAIL and ADMIN_PASSWORD in .env.local (and DEMO_PASSWORD for --demo). Re-running is safe:
 * existing accounts and reports are left alone, so passwords are never overwritten.
 */

async function main() {
  const withDemo = process.argv.includes("--demo");
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminEmail || !/^[^\s@]+@[^\s@]+$/.test(adminEmail)) throw new Error("Set ADMIN_EMAIL in .env.local to the first admin's email address.");
  if (!adminPassword || adminPassword.length < 8) throw new Error("Set ADMIN_PASSWORD (at least 8 characters) in .env.local.");
  const demoPassword = process.env.DEMO_PASSWORD;
  if (withDemo && (!demoPassword || demoPassword.length < 8)) throw new Error("--demo needs DEMO_PASSWORD (at least 8 characters) in .env.local.");

  const db = await getDb();
  await setupDatabase(db);
  const users = await usersCollection();
  const now = new Date();

  const adminName = process.env.ADMIN_NAME?.trim() || "Admin";
  const admin: UserDoc = {
    ...BLANK_USER,
    _id: randomUUID(),
    email: adminEmail,
    name: adminName,
    initials: adminName.slice(0, 2).toUpperCase(),
    color: "#6366f1",
    role: "admin",
    focus: null,
    status: "active",
    passwordHash: await hashPassword(adminPassword),
    emailVerifiedAt: now,
    createdAt: now,
    updatedAt: now,
  };
  const adminResult = await users.updateOne({ email: adminEmail }, { $setOnInsert: admin }, { upsert: true });
  console.log(adminResult.upsertedCount ? `Admin created: ${adminEmail}` : `Admin ${adminEmail} already exists (password left unchanged).`);

  if (!withDemo) return;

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
