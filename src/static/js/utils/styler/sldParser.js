import { readPointStackerTransformation } from "./cluster.js";
import { EXTERNAL_GRAPHIC_FORMATS } from "./constants.js";

/**
 * Creates the SLD parser without requesting external images.
 * @param {Object} options GeoStyler SLD parser options, including sldVersion.
 * @returns {Object} Parser preserving image URLs and escaping XML values.
 */
export function createSldParser(options) {
  class SldParser extends globalThis.GeoStylerSLDParser.SldStyleParser {
    /**
     * Infers a known MIME type from the URL extension without checking image access.
     * @param {string} image Image URL, optionally containing query parameters or a fragment.
     * @returns {Object} GeoStyler XML structure containing OnlineResource and Format.
     */
    getSldExternalResourceOnlineResource(image) {
      const resource = super.getSldExternalResourceOnlineResource(image);
      const extension = image.split(/[?#]/)[0].split(".").pop().toLowerCase();
      const format = EXTERNAL_GRAPHIC_FORMATS[extension];
      if (format) {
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

/**
 * Validates XML syntax and reads an editable SLD without reserializing its source.
 * @param {string} sld User-supplied SLD document.
 * @returns {Promise<Object>} Parsed GeoStyler style.
 * @throws {Error} When XML or SLD rules cannot be read.
 */
export async function parseSld(sld) {
  const xml = new DOMParser().parseFromString(sld, "application/xml");
  if (
    xml.getElementsByTagName("parsererror").length ||
    xml.documentElement.localName !== "StyledLayerDescriptor"
  ) {
    throw new Error(mviewer.tr("style_editor.sld.invalid"));
  }
  const parser = createSldParser({});
  const { output, errors } = await parser.readStyle(sld);
  if (errors && errors.length) {
    throw new Error(errors.map((error) => error.message || error).join("\n"));
  }
  if (!output || !output.rules || !output.rules.length) {
    throw new Error(mviewer.tr("style_editor.sld.invalid"));
  }
  const pointStacker = readPointStackerTransformation(sld);
  if (pointStacker) output.pointStacker = pointStacker;
  return output;
}
