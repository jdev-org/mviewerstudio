import {
  EXTERNAL_GRAPHIC_FORMATS,
  EXTERNAL_GRAPHIC_REQUEST_TIMEOUT,
} from "./constants.js";

/**
 * Checks image access and MIME type through the backend's outgoing proxy.
 * @param {string} image Image URL.
 * @returns {Promise<string>} Supported image MIME type reported by the backend.
 * @throws {Error} If the image is unavailable or its MIME type is unsupported.
 */
export async function loadImageFormat(image) {
  let response;
  let result;
  try {
    const url = new URL(image, globalThis.location.href);
    const params = new URLSearchParams({ url: url.href });
    response = await fetch(`api/styles/image/check?${params}`, {
      signal: AbortSignal.timeout(EXTERNAL_GRAPHIC_REQUEST_TIMEOUT),
    });
    result = await response.json();
    if (!result || typeof result !== "object") {
      throw new Error("Invalid image validation response.");
    }
  } catch {
    throw new Error(
      mviewer.tr("style_editor.error.external_graphic_access").replace("{url}", image)
    );
  }
  if (!response.ok) {
    let error = "access";
    if (result.error === "unavailable" || result.error === "format") {
      error = result.error;
    }
    throw new Error(
      mviewer.tr(`style_editor.error.external_graphic_${error}`).replace("{url}", image)
    );
  }
  const format = result.format;
  if (!Object.values(EXTERNAL_GRAPHIC_FORMATS).includes(format)) {
    throw new Error(
      mviewer.tr("style_editor.error.external_graphic_format").replace("{url}", image)
    );
  }
  return format;
}
