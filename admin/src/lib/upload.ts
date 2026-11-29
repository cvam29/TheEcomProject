import "server-only";
import { api, formError } from "./api";

/** Sends one chosen file to `POST /admin/uploads` (the browser never calls the API): the blob URL, or a readable error. */
export async function uploadImage(file: File): Promise<{ url?: string; error?: string }> {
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
