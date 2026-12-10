import SldEditor from "./sldEditor.js";
import { getRepresentationSupports } from "../../../utils/styler/referential.js";
import ListStyleTypeSelector from "./listStyleTypeSelector.js";
import ListCard from "../../listCard/listCard.js";
import ClassificationPanel from "./ClassificationPanel.js";
import AccordionClassificationPanel from "./accordionClassificationPanel.js";
import { suggestClassificationMode } from "../../../utils/styler/classification/fieldValues.js";
import DataPreview from "./dataPreview.js";
import LegendPreview from "./legendPreview.js";
import { STYLE_TYPES } from "../formDefinitions.js";
import { STYLE_EDITOR_EVENTS } from "../constants.js";
import { STYLE_MODES, CLASSIFICATION_TYPES } from "../../../utils/styler/constants.js";
import { createGeoStylerStyle, geoStylerToSld } from "../../../utils/styler/style.js";
import { sendSldFile, sendJsonStyleStyle } from "../../../utils/styler/requests.js";

let customStyleId = 0;

/**
 * Custom style editor container.
 * @returns {void}
 */
const CustomStyle = function (options = {}) {
  const { geometry = "Point", fields = [], state = null } = options;
  this.options = options;
  this.supports = getRepresentationSupports(options);
  this.geometry = geometry;
  if (this.supports.length && !state) {
    const currentLayerName =
      options.representationLayer ||
      options.layer_name ||
      options.layername ||
      options.id;
    let currentSupport = this.supports.find(
      (support) => support.layerName === currentLayerName
    );
    if (options.geojsonField) {
      const fieldSupport = this.supports.find(
        (support) => support.geojsonField === options.geojsonField
      );
      if (fieldSupport) currentSupport = fieldSupport;
    }
    this.geometry = this.supports[0].geometry;
    if (currentSupport) this.geometry = currentSupport.geometry;
  }
  if (state) this.geometry = state.geometry;
  if (
    this.supports.length &&
    !this.supports.some((support) => support.geometry === this.geometry)
  )
    this.geometry = this.supports[0].geometry;
  this.fields = fields;
  this.state = state;
  this.geoStylerStyle = null;
  this.panels = {};
  this.card = new ListCard({
    title: mviewer.tr("style_editor.title"),
    classes: "custom-style",
  });
  this.element = this.card.element;
  this.legendPreview = new LegendPreview(() => this.getValue());
  for (const eventName of ["input", "change", "update"]) {
    this.element.addEventListener(eventName, () => {
      this.legendPreview.update();
      if (this.sldEditor) this.sldEditor.refresh();
      if (this.preview) this.preview.refreshStyle();
    });
  }
  this.styleTypeSelector = new ListStyleTypeSelector(this.geometry, this.supports);
  if (
    state &&
    this.styleTypeSelector.types.some(
      (type) => type.value === state.type && type.geometry === this.geometry
    )
  ) {
    this.styleTypeSelector.value = state.type;
  }
  this.content = document.createElement("div");
  customStyleId += 1;
  this.content.id = `style-classifications-${customStyleId}`;
  this.styleTypeSelector.element.addEventListener("style-type-change", (event) => {
    this.showType(event.detail);
    if (this.sldEditor) this.sldEditor.refresh();
  });
};

/** Displays panels for the selected mode while preserving their input.
 * @param {string} type Representation mode.
 * @returns {void}
 */
CustomStyle.prototype.showType = function (type) {
  let representation = this.styleTypeSelector.types.find(
    (item) => item.value === type && item.geometry === this.styleTypeSelector.geometry
  );
  if (!representation) {
    representation = this.styleTypeSelector.types.find((item) => item.value === type);
  }
  if (!representation) throw new Error(mviewer.tr("style_editor.error.representation"));
  // Point-only styles select the explicitly configured centroid support.
  this.styleTypeSelector.geometry = representation.geometry;
  this.styleTypeSelector.value = representation.value;
  const geometryChanged = this.geometry !== this.styleTypeSelector.geometry;
  const resetStyle =
    geometryChanged &&
    this.options.type === "csv" &&
    this.options.styleMode !== STYLE_MODES.EXISTING;
  if (resetStyle) {
    // Only the custom CSV style is reset; WMS panels remain available.
    this.panels = {};
    this.state = null;
    this.geoStylerStyle = null;
  }
  this.geometry = this.styleTypeSelector.geometry;
  const panelKey = `${this.geometry}:${type}`;
  if (!this.panels[panelKey]) {
    const options = { type, fields: this.fields, geometry: this.geometry };
    if (type === "proportionalColoredCircles") {
      const definition = STYLE_TYPES.find((item) => item.value === "proportionalCircles");
      this.panels[panelKey] = new AccordionClassificationPanel({
        classification: new ClassificationPanel({
          ...options,
          type: "proportionalCircles",
          styleProp: definition.styleProp.filter(
            (property) => property !== "color" && property !== "ramps"
          ),
          ruleMode: "size",
        }),
        parentId: this.content.id,
        expanded: true,
        title: "style_editor.classification.circle_sizes",
      });

      this.panels[panelKey].colorClassification = new AccordionClassificationPanel({
        classification: new ClassificationPanel({
          ...options,
          classificationModes: CLASSIFICATION_TYPES,
          suggestMode: (field) => this.getClassificationMode(field),
          type: "analyse",
          ruleMode: "color",
        }),
        parentId: this.content.id,
        title: "style_editor.classification.circle_colors",
      });
    } else {
      this.panels[panelKey] = new ClassificationPanel(options);
    }
    if (this.state && this.state.type === type && this.state.geometry === this.geometry) {
      this.panels[panelKey].restore(this.state);
      if (this.state.colorClassification) {
        this.panels[panelKey].colorClassification.restore(this.state.colorClassification);
      }
    }
  }
  if (this.labels) this.labels.setClusterMode(type === "cluster");
  const panels = this.panels[panelKey];
  this.content.classList.toggle("accordion", panels.colorClassification !== undefined);
  this.content.replaceChildren(panels.render());
  if (panels.colorClassification) {
    this.content.appendChild(panels.colorClassification.render());
  }
  if (resetStyle) {
    this.element.dispatchEvent(
      new CustomEvent(STYLE_EDITOR_EVENTS.GEOMETRY_CHANGE, {
        detail: { geometry: this.geometry },
        bubbles: true,
      })
    );
  }
  this.legendPreview.update();
  if (this.sldEditor && !this.sldEditor.modified) this.sldEditor.refresh();
  if (this.preview) {
    if (geometryChanged) this.preview.update();
    else this.preview.refreshStyle();
  }
};

/**
 * Suggests a classification mode using the latest data for the active layer.
 * @param {string} field Selected field name.
 * @returns {string} Numeric or categorical classification type.
 */
CustomStyle.prototype.getClassificationMode = function (field) {
  let layer = this.options;
  if (layer.layerId && typeof config !== "undefined") {
    layer = { ...layer, ...config.temp.layers[layer.layerId] };
  }
  return suggestClassificationMode(layer, field);
};

/**
 * Converts and saves the SLD/JSON pair using a shared unique identifier.
 * Updates the saved object only after both uploads succeed.
 * @param {string} mapId Identifier of the map saved on the server.
 * @param {string} name Style name.
 * @param {string} layerName Technical WMS layer name.
 * @param {string} [styleId] Identifier to reuse when replacing the layer style.
 * @returns {Promise<Object>} Identifier, configuration, GeoStyler style and files.
 */
CustomStyle.prototype.save = async function (
  mapId,
  name,
  layerName,
  styleId = crypto.randomUUID()
) {
  const configuration = this.getValue();
  let geoStylerStyle;
  let sldContent;
  if (configuration.advancedSld !== undefined) {
    const parsed = await this.sldEditor.read();
    sldContent = parsed.sld;
    geoStylerStyle = parsed.style;
    // Keep exact source and graphical settings together for lossless reopening.
    geoStylerStyle.studioConfiguration = structuredClone(configuration);
  } else {
    geoStylerStyle = createGeoStylerStyle(configuration, name);
    sldContent = await geoStylerToSld(geoStylerStyle, { layerName });
  }
  const sld = await sendSldFile(mapId, styleId, sldContent);
  const json = await sendJsonStyleStyle(mapId, styleId, geoStylerStyle);
  this.geoStylerStyle = structuredClone(geoStylerStyle);
  return { styleId, configuration, geoStylerStyle, sld, json };
};

/** Returns the current configuration before SLD conversion.
 * @returns {Object} Mode, geometry, settings and rules.
 */
CustomStyle.prototype.getValue = function () {
  const type = this.styleTypeSelector.value;
  const panels = this.panels[`${this.geometry}:${type}`];
  const value = {
    type,
    geometry: this.geometry,
    ...panels.getValue(),
  };
  if (panels.colorClassification) {
    value.colorClassification = panels.colorClassification.getValue();
  }
  const support = this.supports.find((item) => item.geometry === this.geometry);
  if (support) value.referentialLayer = support.layerName;
  if (this.labels) value.labels = this.labels.getValue();
  if (this.sldEditor && this.sldEditor.modified) {
    value.advancedSld = this.sldEditor.xmlEditor.getValue();
  }
  return value;
};

/**
 * Displays the editor title and the list of representation modes.
 * @returns {HTMLElement} Component element.
 */
CustomStyle.prototype.render = function () {
  if (!this.sldEditor) {
    this.sldEditor = new SldEditor({
      value: (this.state && this.state.advancedSld) || "",
      generate: () => this.generateSld(),
      onChange: () => {
        if (this.preview) this.preview.refreshStyle();
      },
    });
  }
  if (!this.preview) {
    // Panels must exist before the map requests the style configuration.
    this.showType(this.styleTypeSelector.value);
    // Read the form on each refresh to include updated labels and rules.
    this.preview = new DataPreview({
      ...this.options,
      getStyle: () => this.getValue(),
      getSld: () => this.getSld(),
      getSupport: () =>
        this.supports.find((support) => support.geometry === this.geometry),
    });
    this.preview.panel.content.appendChild(this.legendPreview.render());
  }
  this.card.setItems([this.styleTypeSelector.render(), this.content]);
  this.showType(this.styleTypeSelector.value);
  return this.element;
};

/**
 * Keeps fields for future panels and updates existing panels.
 * @param {string[]} fields Available fields.
 * @returns {void}
 */
CustomStyle.prototype.setFields = function (fields) {
  this.fields = fields;
  Object.values(this.panels).forEach((panel) => {
    panel.setFields(fields);
    if (panel.colorClassification) {
      panel.colorClassification.setFields(fields);
    }
  });
};

/** @returns {Promise<string>} SLD generated from the current graphical form. */
CustomStyle.prototype.generateSld = function () {
  const style = createGeoStylerStyle(
    this.getValue(),
    this.options.name || mviewer.tr("style_editor.title")
  );
  const support = this.supports.find((item) => item.geometry === this.geometry);
  let layerName = this.options.id;
  if (support && this.options.type === "wms") layerName = support.layerName;
  return geoStylerToSld(style, {
    layerName,
    builderOptions: { format: true },
  });
};

/** @returns {Promise<string>} Validated manual source or the latest generated SLD. */
CustomStyle.prototype.getSld = async function () {
  if (this.sldEditor.modified) {
    const parsed = await this.sldEditor.read();
    this.legendPreview.setStyle(parsed.style);
    return parsed.sld;
  }
  return this.generateSld();
};

export default CustomStyle;
