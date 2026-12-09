import Accordion from "../../accordion/accordion.js";
import XmlEditor from "../../xmlEditor/xmlEditor.js";
import { SLD_EDITOR_DELAY } from "../constants.js";
import { parseSld } from "../../../utils/styler/sldParser.js";
import escapeHtml from "../../../utils/escapeHtml.js";

/** Live SLD source editor, retaining unfinished input until it is corrected. */
export default class SldEditor {
  /**
   * @param {Object} options Initial source, source generator and preview refresh callback.
   */
  constructor({ value = "", generate, onChange }) {
    this.generate = generate;
    this.onChange = onChange;
    this.modified = !!value;
    this.revision = 0;
    this.panel = new Accordion({
      title: mviewer.tr("style_editor.sld.title"),
      classes: "advanced mt-3 style-sld-editor",
    });
    this.element = this.panel.element;
    const advancedSwitch = document.getElementById("SwitchAdvanced");
    if (!advancedSwitch || !advancedSwitch.checked) this.element.style.display = "none";
    const description = document.createElement("p");
    description.className = "small text-muted";
    description.textContent = mviewer.tr("style_editor.sld.description");
    this.xmlEditor = new XmlEditor({ label: mviewer.tr("style_editor.sld.title") });
    this.xmlEditor.setValue(value);
    this.status = document.createElement("p");
    this.status.className = "small text-danger mt-2";
    this.status.setAttribute("role", "status");
    this.panel.content.append(description, this.xmlEditor.render(), this.status);
    for (const eventName of ["input", "change"]) {
      this.element.addEventListener(eventName, (event) => event.stopPropagation());
    }
    this.xmlEditor.editor.addEventListener("input", () => {
      this.modified = true;
      this.revision += 1;
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.onChange(), SLD_EDITOR_DELAY);
    });
  }

  /** Regenerates source after a graphical form change, ignoring older conversions. */
  async refresh() {
    const revision = ++this.revision;
    this.modified = false;
    clearTimeout(this.timer);
    try {
      const sld = await this.generate();
      if (revision !== this.revision) return;
      this.xmlEditor.setValue(sld);
      this.status.textContent = "";
    } catch (error) {
      if (revision === this.revision) {
        // A single field interaction can emit both input and change events.
        if (this.status.textContent !== error.message) {
          alertCustom(escapeHtml(error.message), "danger");
        }
        this.status.textContent = error.message;
      }
    }
  }

  /**
   * Validates the latest source before previewing or saving it.
   * @returns {Promise<Object>} Exact SLD source and parsed GeoStyler style.
   */
  async read() {
    const sld = this.xmlEditor.getValue();
    const revision = this.revision;
    try {
      const style = await parseSld(sld);
      if (revision === this.revision) this.status.textContent = "";
      return { sld, style };
    } catch (error) {
      if (revision === this.revision) this.status.textContent = error.message;
      throw error;
    }
  }

  /** @returns {HTMLElement} Advanced editor section. */
  render() {
    return this.element;
  }
}
