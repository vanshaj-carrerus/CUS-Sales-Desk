import { requireAdmin } from "@/server/auth";
import { IMPORT_LIMITS } from "@/lib/dataTransfer";
import { ApiError, json, readQuery, route } from "@/server/http";
import { importWorkbook } from "@/server/transfer/importWorkbook";
import { importFields, importQuery } from "@/server/validation";

/**
 * POST multipart/form-data: `file` (.xlsx), `datasets` (comma-separated), optional `overwrite=true`.
 * `?dryRun=true` only checks the file and says what an import would do. Nothing is written then.
 */
export const POST = route(async (request) => {
  const session = await requireAdmin();
  const { dryRun } = readQuery(request, importQuery);

  // Refuse oversized bodies before reading them into memory (a little headroom for the multipart framing).
  const length = Number(request.headers.get("content-length"));
  if (!Number.isFinite(length) || length <= 0) throw new ApiError(411, "The upload is missing its size.");
  if (length > IMPORT_LIMITS.maxFileBytes + 64 * 1024) throw new ApiError(413, `The file can be at most ${IMPORT_LIMITS.maxFileBytes / 1024 / 1024} MB.`);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw new ApiError(400, "Send the file as multipart/form-data.");
  }
  const file = form.get("file");
  if (!(file instanceof File)) throw new ApiError(400, "Attach the workbook in a field named “file”.");
  const fields = importFields.parse({ datasets: form.get("datasets") ?? "", ...(form.get("overwrite") ? { overwrite: form.get("overwrite") } : {}) });

  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.length === 0) throw new ApiError(400, "That file is empty.");
  if (bytes.length > IMPORT_LIMITS.maxFileBytes) throw new ApiError(413, `The file can be at most ${IMPORT_LIMITS.maxFileBytes / 1024 / 1024} MB.`);
  // An .xlsx is a zip archive. Check the bytes, not the name or the type the browser reported.
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new ApiError(415, "Upload an Excel workbook (.xlsx).");

  const result = await importWorkbook(session, bytes, { datasets: fields.datasets, overwrite: fields.overwrite === "true", dryRun: dryRun === "true" });
  return json(result);
});
