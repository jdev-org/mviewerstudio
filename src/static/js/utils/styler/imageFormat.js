import {
  EXTERNAL_GRAPHIC_FORMATS,
  EXTERNAL_GRAPHIC_REQUEST_TIMEOUT,
} from "./constants.js";

/**
 * Validates an image URL and reads its MIME type without downloading the body.
 * Cross-origin servers must allow CORS, even when the URL has a known extension.
 * @param {string} image Image URL.
 * @returns {Promise<string>} Supported image MIME type reported by the server.
 * @throws {Error} If the image is unavailable or its MIME type is unsupported.
 */
export async function loadImageFormat(image) {
  let response;
  try {
    const options = {
      method: "HEAD",
      credentials: "omit",
      signal: AbortSignal.timeout(EXTERNAL_GRAPHIC_REQUEST_TIMEOUT),
    };
    response = await fetch(image, options);
    // Some download endpoints only support GET; stop the body once headers arrive.
    if (response.status === 405 || response.status === 501) {
      response = await fetch(image, { ...options, method: "GET" });
      if (response.body) await response.body.cancel();
    }
  } catch {
    // Browsers cannot distinguish a CORS rejection from other network failures.
    throw new Error(
      mviewer.tr("style_editor.error.external_graphic_access").replace("{url}", image)
    );
  }
  if (!response.ok) {
    throw new Error(
      mviewer
        .tr("style_editor.error.external_graphic_unavailable")
        .replace("{url}", image)
    );
  }
  const contentType = response.headers.get("Content-Type") || "";
  const format = contentType.split(";")[0].trim().toLowerCase();
  if (!Object.values(EXTERNAL_GRAPHIC_FORMATS).includes(format)) {
    throw new Error(
      mviewer.tr("style_editor.error.external_graphic_format").replace("{url}", image)
    );
  }
  return format;
}
