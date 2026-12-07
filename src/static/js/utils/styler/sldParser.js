import { EXTERNAL_GRAPHIC_FORMATS } from "./constants.js";

/**
 * Creates the SLD parser with image format detection independent of URL parameters.
 * @param {Object} options GeoStyler SLD parser options, including sldVersion.
 * @returns {Object} Parser escaping XML values, preserving image URLs and filling recognized MIME types.
 */
export function createSldParser(options) {
  class SldParser extends globalThis.GeoStylerSLDParser.SldStyleParser {
    /**
     * Adds the image MIME type to the ExternalGraphic structure before serialization.
     * @param {string} image Image URL, optionally containing query parameters or a fragment.
     * @returns {Object} GeoStyler XML structure containing OnlineResource and Format.
     */
    getSldExternalResourceOnlineResource(image) {
      const resource = super.getSldExternalResourceOnlineResource(image);
      const path = image.split(/[?#]/)[0];
      const extension = path.split(".").pop().toLowerCase();
      if (Object.hasOwn(EXTERNAL_GRAPHIC_FORMATS, extension)) {
        const format = EXTERNAL_GRAPHIC_FORMATS[extension];
        const externalGraphic = this.getTagName("ExternalGraphic");
        const formatTag = this.getTagName("Format");
        resource[externalGraphic][1][formatTag] = [{ "#text": format }];
      }
      return resource;
    }
  }
  return new SldParser({
    ...options,
    builderOptions: {
      ...options.builderOptions,
      // Escape URL parameters during serialization, exactly once.
      processEntities: true,
    },
  });
}
