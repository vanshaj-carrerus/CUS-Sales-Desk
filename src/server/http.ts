import { MongoServerError } from "mongodb";
import { unstable_rethrow } from "next/navigation";
import type { NextRequest } from "next/server";
import { ZodError, type ZodType } from "zod";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const NO_STORE = { "Cache-Control": "no-store" };

export function json(data: unknown, init: { status?: number; headers?: HeadersInit } = {}): Response {
  return Response.json(data, { status: init.status ?? 200, headers: { ...NO_STORE, ...init.headers } });
}

export function errorResponse(status: number, message: string): Response {
  return json({ error: message }, { status });
}

function describe(err: ZodError): string {
  return err.issues
    .slice(0, 3)
    .map((i) => (i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message))
    .join("; ");
}

/** Parses the JSON body against a schema. Requires `Content-Type: application/json` (also blocks plain cross-site form posts). */
export async function readJson<T>(request: NextRequest, schema: ZodType<T>): Promise<T> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    throw new ApiError(415, "Send the request body as application/json.");
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ApiError(400, "The request body is not valid JSON.");
  }
  const result = schema.safeParse(body);
  if (!result.success) throw new ApiError(400, describe(result.error));
  return result.data;
}

/** Parses URL search params against a schema. */
export function readQuery<T>(request: NextRequest, schema: ZodType<T>): T {
  const result = schema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!result.success) throw new ApiError(400, describe(result.error));
  return result.data;
}

export const isDuplicateKey = (err: unknown): boolean => err instanceof MongoServerError && err.code === 11000;

/**
 * Wraps a route handler so every failure becomes a clean JSON error:
 * `ApiError` keeps its status, anything unexpected is logged and returned as a generic 500.
 */
export function route<C = unknown>(handler: (request: NextRequest, ctx: C) => Promise<Response>) {
  return async (request: NextRequest, ctx: C): Promise<Response> => {
    try {
      return await handler(request, ctx);
    } catch (err) {
      if (err instanceof ApiError) return errorResponse(err.status, err.message);
      if (err instanceof ZodError) return errorResponse(400, describe(err));
      // Next.js signals "this needs a real request" (cookies(), headers()...) by throwing; let it through.
      unstable_rethrow(err);
      console.error(`[api] ${request.method} ${request.nextUrl.pathname} failed:`, err);
      return errorResponse(500, "Something went wrong on the server. Please try again.");
    }
  };
}
