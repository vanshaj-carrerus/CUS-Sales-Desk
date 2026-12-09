import { loginAttemptsCollection } from "./db";
import { ApiError } from "./http";

const MAX_FAILURES = 8;
const WINDOW_MS = 15 * 60 * 1000;

/**
 * Failed-login throttle. Counters live in MongoDB (not process memory) so the limit
 * holds across serverless instances; a TTL index removes them after the window.
 */

export async function assertNotLocked(key: string): Promise<void> {
  const attempts = await loginAttemptsCollection();
  const doc = await attempts.findOne({ _id: key });
  if (doc && doc.expiresAt > new Date() && doc.count >= MAX_FAILURES) {
    const minutes = Math.max(1, Math.ceil((doc.expiresAt.getTime() - Date.now()) / 60_000));
    throw new ApiError(429, `Too many failed attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`);
  }
}

export async function recordFailure(key: string): Promise<void> {
  const attempts = await loginAttemptsCollection();
  const now = new Date();
  // Start a fresh window if the previous one has lapsed but the TTL sweep hasn't removed it yet.
  await attempts.deleteOne({ _id: key, expiresAt: { $lte: now } });
  await attempts.updateOne(
    { _id: key },
    { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(now.getTime() + WINDOW_MS) } },
    { upsert: true },
  );
}

export async function clearFailures(key: string): Promise<void> {
  const attempts = await loginAttemptsCollection();
  await attempts.deleteOne({ _id: key });
}
