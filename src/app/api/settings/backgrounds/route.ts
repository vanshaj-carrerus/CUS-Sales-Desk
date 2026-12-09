import { requireSession } from "@/server/auth";
import { ApiError, json, route } from "@/server/http";
import { LIMITS } from "@/lib/appearance";
import { addBackground } from "@/server/settings";

/** POST multipart/form-data with a `file` field: upload an image to use as a background. */
export const POST = route(async (request) => {
  const { userId } = await requireSession();

  // Refuse oversized bodies before reading them into memory (a little headroom for the multipart framing).
  const length = Number(request.headers.get("content-length"));
  if (!Number.isFinite(length) || length <= 0) throw new ApiError(411, "The upload is missing its size.");
  if (length > LIMITS.maxImageBytes + 64 * 1024) throw new ApiError(413, `Images can be at most ${LIMITS.maxImageBytes / 1024 / 1024} MB.`);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw new ApiError(400, "Send the image as multipart/form-data.");
  }
  const file = form.get("file");
  if (!(file instanceof File)) throw new ApiError(400, "Attach the image in a field named “file”.");

  const image = await addBackground(userId, file.name, Buffer.from(await file.arrayBuffer()));
  return json({ image }, { status: 201 });
});
