// Image upload limits, shared by the server (lib/upload.ts) and the product form's pre-submit check.
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
/**
 * At most this many files per submit. With `serverActions.bodySizeLimit` at 30 MB (next.config.ts), five 5 MB files
 * plus the form's text always fit, so an honest browser never hits Next's body limit, which can't be caught.
 */
export const MAX_FILES_PER_POST = 5;
