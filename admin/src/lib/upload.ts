import "server-only";
import { api, formError } from "./api";
import { IMAGE_TYPES, MAX_IMAGE_BYTES } from "./upload-limits";

/** A readable reason the file can't be uploaded (wrong type, over 5 MB), or null. Checked before anything is forwarded. */
export const imageProblem = (file: File) =>
  !IMAGE_TYPES.includes(file.type) ? `${file.name} isn't a JPEG, PNG or WebP image.` : file.size > MAX_IMAGE_BYTES ? `${file.name} is over 5 MB.` : null;

/** Sends one chosen file to `POST /admin/uploads` (the browser never calls the API): the blob URL, or a readable error. */
export async function uploadImage(file: File): Promise<{ url?: string; error?: string }> {
  const problem = imageProblem(file);
  if (problem) return { error: problem };
  const { data, error, response } = await api().POST("/admin/uploads", {
    body: {},
    bodySerializer: () => {
      const fd = new FormData();
      fd.append("file", file);
      return fd;
    },
  });
  return data ? { url: data.url } : { error: formError(error, response.status).error };
}

/** The non-empty files posted under `name`. */
export const chosenFiles = (form: FormData, name: string) =>
  form.getAll(name).filter((f): f is File => f instanceof File && f.size > 0);
