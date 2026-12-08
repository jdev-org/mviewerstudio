import { loadGristCsv } from "../../../utils/grist/csvSource.js";
import SpinnerGrow from "../../spinnergrow/spinnergrow.js";

/** Load style data using the Grist key validated by the layer modal. */
export default class GristStyleSource {
  /**
   * @param {Object} options Grist CSV source and data callbacks.
   * @param {string} options.url CSV download URL.
   * @param {Function} options.onLoad Callback receiving successfully loaded data.
   * @param {Function} [options.onReadyChange] Callback controlling editor availability.
   */
  constructor({ url, onLoad, onReadyChange = () => {} }) {
    this.url = url;
    this.onLoad = onLoad;
    this.onReadyChange = onReadyChange;
    this.ready = false;
    this.element = document.createElement("div");
    this.element.className = "grist-style-source mb-3";
    this.status = document.createElement("p");
    this.status.setAttribute("role", "status");
    this.spinner = new SpinnerGrow({
      label: mviewer.tr("modal.layer.grist.preview.loading"),
      visible: false,
      classes: "mb-2",
    });
    this.element.append(this.spinner.render(), this.status);
  }

  /**
   * Load rows and headers, including headers from empty tables.
   * @param {string} apiKey Key validated by the shared Grist form.
   * @returns {Promise<void>} Update data or display a loading error.
   */
  async load(apiKey) {
    this.validatedApiKey = apiKey;
    this.setReady(false);
    const request = {};
    this.request = request;
    this.element.setAttribute("aria-busy", "true");
    this.spinner.setVisible(true);
    this.status.className = "text-muted";
    this.status.textContent = mviewer.tr("modal.layer.grist.preview.loading");
    try {
      const data = await loadGristCsv(this.url, apiKey);
      if (this.request !== request) return;
      this.onLoad(data);
      this.setReady(true);
      this.status.textContent = "";
    } catch (error) {
      if (this.request !== request) return;
      this.status.className = "text-danger";
      this.status.textContent = error.message;
    } finally {
      if (this.request === request) {
        this.element.setAttribute("aria-busy", "false");
        this.spinner.setVisible(false);
      }
    }
  }

  /**
   * Enable the editor only after authenticated data has loaded.
   * @param {boolean} ready Whether data is available for editing.
   * @returns {void}
   */
  setReady(ready) {
    this.ready = ready;
    this.onReadyChange(ready);
  }

  /** @returns {HTMLElement} Loading status, using the shared session key. */
  render() {
    const apiKey = window.sessionStorage.getItem("mviewerstudio.grist.apiKey");
    if (!apiKey) {
      this.validatedApiKey = "";
      this.request = null;
      this.setReady(false);
      this.element.setAttribute("aria-busy", "false");
      this.spinner.setVisible(false);
      this.status.className = "text-warning";
      this.status.textContent = mviewer.tr("modal.layer.api_key_required");
    } else if (apiKey !== this.validatedApiKey) {
      this.load(apiKey);
    }
    return this.element;
  }
}
