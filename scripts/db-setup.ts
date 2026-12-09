import { closeDb, getDb } from "@/server/db";
import { setupDatabase } from "@/server/schema";

/** Creates the collections with their validators and indexes. Safe to run as often as you like. */
async function main() {
  const db = await getDb();
  await setupDatabase(db);
  console.log(`Database "${db.databaseName}" is ready: collections, validators and indexes are in place.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(closeDb);
