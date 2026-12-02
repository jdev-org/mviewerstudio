import { REFERENTIAL_GEOMETRY_FIELDS } from "../../../utils/styler/constants.js";

/**
 * Extrait un échantillon GeoJSON des données WFS ou des lignes CSV/Grist (GeoJSON, WKT ou XY).
 * @param {Object} layer Données et paramètres de localisation de la couche.
 * @param {number} limit Nombre maximal de géométries.
 * @returns {Object[]} Entités GeoJSON avec les attributs du tableau, sans la colonne GeoJSON.
 */
export function getPreviewFeatures(layer, limit) {
  const features = [];
  if (layer.type !== "csv") {
    for (const feature of layer.features || []) {
      if (!feature.geometry) continue;
      features.push(feature);
      if (features.length === limit) break;
    }
    return features;
  }
  for (const row of layer.csvData || []) {
    let geometries = [];
    if (layer.geojsonField) {
      let value = row[layer.geojsonField];
      if (!value) continue;
      if (typeof value === "string") {
        try {
          if (value.trim().startsWith("{")) {
            value = JSON.parse(value);
          } else {
            // keep native coordonates - projection will be managed by map
            const geometry = new ol.format.WKT().readGeometry(value.trim());
            value = new ol.format.GeoJSON().writeGeometryObject(geometry);
          }
        } catch {
          continue;
        }
      }
      if (value.type === "FeatureCollection") {
        if (!Array.isArray(value.features)) continue;
        geometries = value.features.map((feature) => feature.geometry);
      } else if (value.type === "Feature") {
        geometries = [value.geometry];
      } else {
        geometries = [value];
      }
    } else {
      const values = [row[layer.xfield || "longitude"], row[layer.yfield || "latitude"]];
      const coordinates = values.map((value) => {
        if (typeof value === "number") return value;
        if (typeof value !== "string" || !value.trim()) return NaN;
        return +value.trim().replace(",", ".");
      });
      if (!coordinates.every(Number.isFinite)) continue;
      geometries = [{ type: "Point", coordinates }];
    }
    const properties = { ...row };
    if (layer.geojsonField) {
      delete properties[layer.geojsonField];
      delete properties[layer.joinGeometryField];
      delete properties[layer.joinCentroidField];
      delete properties[REFERENTIAL_GEOMETRY_FIELDS.Point];
    }
    for (const geometry of geometries) {
      if (!geometry || !geometry.type) continue;
      // Les filtres SLD portent sur les colonnes Grist, même si la cellule contient un Feature.
      features.push({ type: "Feature", geometry, properties });
      // Limiter les géométries affichées : une seule ligne peut contenir une FeatureCollection.
      if (features.length === limit) return features;
    }
  }
  return features;
}
