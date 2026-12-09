import { requireSession } from "@/server/auth";
import { ApiError, json, route } from "@/server/http";
import { deleteBackground, readBackground } from "@/server/settings";

type Ctx = RouteContext<"/api/settings/backgrounds/[id]">;

/** The image itself, for its owner only. Ids never repeat, so the browser may keep it for good. */
export const GET = route<Ctx>(async (_request, ctx) => {
  const { userId } = await requireSession();
  const { id } = await ctx.params;
  const image = await readBackground(userId, id);
  if (!image) throw new ApiError(404, "Image not found.");
  return new Response(image.bytes as BodyInit, {
    headers: {
      "Content-Type": image.mime,
      "Content-Length": String(image.bytes.length),
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
});

/** Delete one of your own images. If it was your background, you're switched back to the default. */
export const DELETE = route<Ctx>(async (_request, ctx) => {
  const { userId } = await requireSession();
  const { id } = await ctx.params;
  await deleteBackground(userId, id);
  return json({ ok: true });
});
