/** Reads a required environment variable or fails with a message that says which one is missing. */
export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}. See .env.example.`);
  return value;
}

export const DB_NAME = process.env.MONGODB_DB || "cus-sales-desk";

/**
 * Public address of the app, used to build links in emails. Set APP_URL in production;
 * in development it falls back to the address the admin is browsing from.
 */
export function appUrl(requestOrigin: string): string {
  const configured = process.env.APP_URL?.trim().replace(/\/+$/, "");
  if (configured) return configured;
  if (process.env.NODE_ENV === "production") throw new Error("Missing environment variable APP_URL (needed for links in emails).");
  return requestOrigin;
}
