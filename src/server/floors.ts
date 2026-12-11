import { randomUUID } from "node:crypto";
import type { Floor, Session } from "@/types/sales";
import { floorsCollection, usersCollection } from "./db";
import { ApiError, isDuplicateKey } from "./http";
import { floorNameKey, type FloorDoc } from "./models";

const DUPLICATE_FLOOR = "A floor with this name already exists.";
const normalizeName = (name: string) => name.trim().replace(/\s+/g, " ");

/** Admins with every floor see all of them; everyone else only the floors they are on. */
const canSeeFloor = (session: Session, floorId: string) => session.allFloors || session.floorIds.includes(floorId);

export async function listFloorsFor(session: Session): Promise<Floor[]> {
  const floors = await floorsCollection();
  const docs = await floors.find(session.allFloors ? {} : { _id: { $in: session.floorIds } }).sort({ nameKey: 1 }).toArray();
  if (docs.length === 0) return [];

  const counts = await (await usersCollection())
    .aggregate<{ _id: string; n: number }>([{ $unwind: "$floorIds" }, { $match: { floorIds: { $in: docs.map((d) => d._id) } } }, { $group: { _id: "$floorIds", n: { $sum: 1 } } }])
    .toArray();
  const people = new Map(counts.map((c) => [c._id, c.n]));
  return docs.map((d) => ({ id: d._id, name: d.name, people: people.get(d._id) ?? 0 }));
}

/** Throws unless every id is a floor that exists. Returns them de-duplicated. */
export async function assertFloorsExist(ids: readonly string[]): Promise<string[]> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return unique;
  const found = await (await floorsCollection()).countDocuments({ _id: { $in: unique } });
  if (found !== unique.length) throw new ApiError(400, "One of the chosen floors doesn't exist any more. Reload the page and try again.");
  return unique;
}

export async function createFloor(session: Session, name: string): Promise<Floor> {
  const now = new Date();
  const doc: FloorDoc = { _id: randomUUID(), name: normalizeName(name), nameKey: floorNameKey(name), createdAt: now, updatedAt: now };
  try {
    await (await floorsCollection()).insertOne(doc);
  } catch (err) {
    if (isDuplicateKey(err)) throw new ApiError(409, DUPLICATE_FLOOR);
    throw err;
  }
  // An admin who isn't on every floor would otherwise lose sight of the floor they just made.
  if (!session.allFloors) {
    await (await usersCollection()).updateOne({ _id: session.userId }, { $addToSet: { floorIds: doc._id }, $set: { updatedAt: now } });
  }
  return { id: doc._id, name: doc.name, people: session.allFloors ? 0 : 1 };
}

export async function renameFloor(session: Session, id: string, name: string): Promise<void> {
  if (!canSeeFloor(session, id)) throw new ApiError(404, "Floor not found.");
  try {
    const { matchedCount } = await (await floorsCollection()).updateOne(
      { _id: id },
      { $set: { name: normalizeName(name), nameKey: floorNameKey(name), updatedAt: new Date() } },
    );
    if (matchedCount === 0) throw new ApiError(404, "Floor not found.");
  } catch (err) {
    if (isDuplicateKey(err)) throw new ApiError(409, DUPLICATE_FLOOR);
    throw err;
  }
}

/** A floor can only go once nobody is on it: moving people is a decision for a person, not a side effect of a delete. */
export async function deleteFloor(session: Session, id: string): Promise<void> {
  if (!canSeeFloor(session, id)) throw new ApiError(404, "Floor not found.");
  const people = await (await usersCollection()).countDocuments({ floorIds: id });
  if (people > 0) {
    throw new ApiError(409, `${people} ${people === 1 ? "person is" : "people are"} still on this floor. Move them to another floor first.`);
  }
  const { deletedCount } = await (await floorsCollection()).deleteOne({ _id: id });
  if (deletedCount === 0) throw new ApiError(404, "Floor not found.");
}
