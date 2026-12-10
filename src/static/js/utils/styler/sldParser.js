import { readPointStackerTransformation } from "./cluster.js";
import { loadImageFormat } from "./imageFormat.js";

/**
 * Collects unique image URLs, including graphic fills and strokes.
 * @param {Object} symbolizer GeoStyler symbolizer.
 * @param {Set<string>} images Set updated with the referenced image URLs.
 */
function collectImageUrls(symbolizer, images) {
  if (symbolizer.kind === "Icon" && typeof symbolizer.image === "string") {
    images.add(symbolizer.image);
  }
  if (symbolizer.graphicFill) collectImageUrls(symbolizer.graphicFill, images);
  if (symbolizer.graphicStroke) collectImageUrls(symbolizer.graphicStroke, images);
}

/**
 * Creates the SLD parser with HTTP image validation and MIME type detection.
 * @param {Object} options GeoStyler SLD parser options, including sldVersion.
 * @param {boolean} [options.validateImages=false] Check external images for WMS rendering.
 * @returns {Object} Parser escaping XML values, preserving image URLs and filling recognized MIME types.
 */
export function createSldParser(options) {
  const { validateImages = false, ...parserOptions } = options;
  class SldParser extends globalThis.GeoStylerSLDParser.SldStyleParser {
    /**
     * Resolves image formats before the synchronous XML serialization.
     * @param {Object} style GeoStyler style, left unchanged.
     * @returns {Promise<Object>} GeoStyler serialization result.
     * @throws {Error} If an image format cannot be determined.
     */
    async writeStyle(style) {
      this.imageFormats = new Map();
      if (!validateImages) return super.writeStyle(style);
      const images = new Set();
      for (const rule of style.rules) {
        for (const symbolizer of rule.symbolizers) collectImageUrls(symbolizer, images);
      }
      this.imageFormats = new Map(
        await Promise.all(
          [...images].map(async (image) => [image, await loadImageFormat(image)])
        )
      );
      return super.writeStyle(style);
    }

    /**
     * Adds the image MIME type to the ExternalGraphic structure before serialization.
     * @param {string} image Image URL, optionally containing query parameters or a fragment.
     * @returns {Object} GeoStyler XML structure containing OnlineResource and Format.
     */
    getSldExternalResourceOnlineResource(image) {
      const resource = super.getSldExternalResourceOnlineResource(image);
      const format = this.imageFormats.get(image);
      if (format) {
        const externalGraphic = this.getTagName("ExternalGraphic");
        const formatTag = this.getTagName("Format");
        resource[externalGraphic][1][formatTag] = [{ "#text": format }];
      }
      return resource;
    }
  }
  return new SldParser({
    ...parserOptions,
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
