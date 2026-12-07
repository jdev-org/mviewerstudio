import { FieldsPanel } from "./fields.js";
import { SYMBOL_FIELDS, SYMBOL_SHAPES } from "../../formDefinitions.js";
import {
  DEFAULT_SYMBOL,
  DEFAULT_CLUSTER_SYMBOL,
} from "../../../../utils/styler/constants.js";

/** Paramètres de taille et de forme d'un symbole ponctuel. */
export default class SymbolPanel extends FieldsPanel {
  constructor(values = {}, type = "simple") {
    let fields = SYMBOL_FIELDS;
    let shapes = SYMBOL_SHAPES;
    if (type === "simple") {
      fields = fields
        .filter((field) => field.name !== "minSize")
        .map((field) => {
          if (field.name === "maxSize") {
            return { ...field, label: "style_editor.field.symbolSize" };
          }
          return field;
        });
    }
    if (type === "cluster") {
      fields = fields
        .filter((field) => field.name !== "externalGraphic")
        .map((field) => ({
          ...field,
          label:
            field.name === "minSize"
              ? "style_editor.field.minRadius"
              : "style_editor.field.maxRadius",
        }));
      shapes = shapes.filter((shape) => shape.value === DEFAULT_SYMBOL.shape);
      values = {
        ...DEFAULT_CLUSTER_SYMBOL,
        ...values,
        shape: DEFAULT_SYMBOL.shape,
        externalGraphic: "",
      };
      values.minSize /= 2;
      values.maxSize /= 2;
    }
    super(
      "style_editor.section.symbol",
      [
        ...fields.filter((field) => field.name !== "externalGraphic"),
        { name: "shape", label: "style_editor.field.shape", options: shapes },
        ...fields.filter((field) => field.name === "externalGraphic"),
      ],
      { ...DEFAULT_SYMBOL, ...values }
    );
    this.type = type;
  }

  /** Affiche le champ d'URL uniquement pour un symbole externe.
   * @returns {HTMLElement} Carte contenant les paramètres du symbole.
   */
  render() {
    const element = super.render();
    const externalGraphic = element.querySelector('[name="externalGraphic"]');
    if (!externalGraphic) return element;

    const shape = element.querySelector('[name="shape"]');
    const updateVisibility = () => {
      const visible = shape.value === "external";
      externalGraphic.closest("label").classList.toggle("d-none", !visible);
      // Une URL masquée ne doit pas bloquer la validation du formulaire.
      externalGraphic.disabled = !visible;
      if (!visible) externalGraphic.value = "";
    };
    shape.addEventListener("change", updateVisibility);
    updateVisibility();
    return element;
  }

  /** Synchronise la taille uniforme et convertit les rayons des clusters en diamètres.
   * @returns {Object} Paramètres du symbole avec tailles en pixels.
   */
  getValue() {
    const values = super.getValue();
    if (this.type === "simple") values.minSize = values.maxSize;
    if (this.type === "cluster") {
      values.minSize *= 2;
      values.maxSize *= 2;
    }
    return values;
  }
}
