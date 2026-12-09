import { randomUUID } from "node:crypto";
import { Binary } from "mongodb";
import { DEFAULT_SETTINGS, LIMITS, type BackgroundInfo, type UserSettings } from "@/lib/appearance";
import { backgroundsCollection, userSettingsCollection } from "./db";
import { ApiError } from "./http";
import type { BackgroundDoc } from "./models";

const toInfo = (d: Pick<BackgroundDoc, "_id" | "name" | "size" | "createdAt">): BackgroundInfo => ({
  id: d._id,
  name: d.name,
  size: d.size,
  createdAt: d.createdAt.toISOString(),
});

/** What the file's first bytes say it is. The client-supplied type and file name are never trusted. */
export function sniffImage(bytes: Uint8Array): BackgroundDoc["mime"] | null {
  const startsWith = (sig: number[], offset = 0) => sig.every((b, i) => bytes[offset + i] === b);
  if (startsWith([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith([0x52, 0x49, 0x46, 0x46]) && startsWith([0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  return null;
}

export async function getSettings(userId: string): Promise<{ settings: UserSettings; tourSeen: boolean }> {
  const doc = await (await userSettingsCollection()).findOne({ _id: userId });
  if (!doc) return { settings: DEFAULT_SETTINGS, tourSeen: false };
  return {
    // Merged over the defaults so fields added in later versions are always present.
    settings: {
      ...DEFAULT_SETTINGS,
      ...doc.settings,
      colors: { ...DEFAULT_SETTINGS.colors, ...doc.settings.colors },
      background: { ...DEFAULT_SETTINGS.background, ...doc.settings.background },
    },
    tourSeen: Boolean(doc.tourSeenAt),
  };
}

/** Remembers that this person has been through (or skipped) the first-login tour. Safe to repeat. */
export async function markTourSeen(userId: string): Promise<void> {
  const now = new Date();
  await (await userSettingsCollection()).updateOne(
    { _id: userId },
    { $set: { tourSeenAt: now }, $setOnInsert: { settings: DEFAULT_SETTINGS, updatedAt: now } },
    { upsert: true },
  );
}

export async function saveSettings(userId: string, settings: UserSettings): Promise<UserSettings> {
  const imageId = settings.background.type === "image" ? settings.background.imageId : null;
  if (imageId) {
    const owned = await (await backgroundsCollection()).countDocuments({ _id: imageId, userId }, { limit: 1 });
    if (!owned) throw new ApiError(400, "That image isn't one of yours.");
  }
  await (await userSettingsCollection()).updateOne({ _id: userId }, { $set: { settings, updatedAt: new Date() } }, { upsert: true });
  return settings;
}

export async function listBackgrounds(userId: string): Promise<BackgroundInfo[]> {
  const docs = await (await backgroundsCollection())
    .find({ userId }, { projection: { data: 0 } })
    .sort({ createdAt: -1 })
    .toArray();
  return docs.map(toInfo);
}

export async function addBackground(userId: string, name: string, bytes: Buffer): Promise<BackgroundInfo> {
  if (bytes.length === 0) throw new ApiError(400, "That file is empty.");
  if (bytes.length > LIMITS.maxImageBytes) throw new ApiError(413, `Images can be at most ${LIMITS.maxImageBytes / 1024 / 1024} MB.`);
  const mime = sniffImage(bytes);
  if (!mime) throw new ApiError(415, "Upload a JPEG, PNG or WebP image.");

  const backgrounds = await backgroundsCollection();
  if ((await backgrounds.countDocuments({ userId })) >= LIMITS.maxImages) {
    throw new ApiError(409, `You can keep up to ${LIMITS.maxImages} images. Delete one to add another.`);
  }
  const doc: BackgroundDoc = {
    _id: randomUUID(),
    userId,
    name: name.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 120) || "Background",
    mime,
    size: bytes.length,
    data: new Binary(bytes),
    createdAt: new Date(),
  };
  await backgrounds.insertOne(doc);
  return toInfo(doc);
}

/** The image bytes, but only for the person who uploaded it. */
export async function readBackground(userId: string, id: string): Promise<{ mime: string; bytes: Uint8Array } | null> {
  const doc = await (await backgroundsCollection()).findOne({ _id: id, userId });
  return doc ? { mime: doc.mime, bytes: new Uint8Array(doc.data.buffer) } : null;
}

/** Deletes the image and, if it was the active background, falls back to the default. */
export async function deleteBackground(userId: string, id: string): Promise<void> {
  const { deletedCount } = await (await backgroundsCollection()).deleteOne({ _id: id, userId });
  if (deletedCount === 0) throw new ApiError(404, "Image not found.");
  await (await userSettingsCollection()).updateOne(
    { _id: userId, "settings.background.imageId": id },
    { $set: { "settings.background.type": "default", "settings.background.imageId": null, updatedAt: new Date() } },
  );
}

/** Removes everything a user stored here (used when their account is deleted). */
export async function deleteAllForUser(userId: string): Promise<void> {
  await (await backgroundsCollection()).deleteMany({ userId });
  await (await userSettingsCollection()).deleteOne({ _id: userId });
}
