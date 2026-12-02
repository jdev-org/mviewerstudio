import RuleConfigPanel from "./ruleConfigPanel.js";

/** Fenêtre d'édition d'une règle, avec validation et annulation. */
export default class RuleConfig {
  constructor() {
    this.element = document.createElement("dialog");

    this.element.className = "style-rule-dialog";

    this.element.setAttribute("aria-label", mviewer.tr("style_editor.rule.customize"));
  }

  /** Ouvre une copie de la règle ; seule la validation transmet les changements.
   * @param {Object} options Géométrie, type de style, règle et callback onSave.
   */
  open({ geometry, type, rule, ruleMode = "all", onSave }) {
    const panel = new RuleConfigPanel({ geometry, type, rule, ruleMode });
    const readRule = () => {
      const values = panel.getValue();
      if (values.symbol) values.symbol = { ...rule.symbol, ...values.symbol };
      return { ...rule, ...values };
    };

    this.element.innerHTML = `
      <form>
        <header>
          <h5>${mviewer.tr("style_editor.rule.customize")}</h5>
          <button type="button" class="btn-close" data-close aria-label="${mviewer.tr("close")}">×</button>
        </header>
        <div class="style-rule-dialog__body"></div>
        <footer>
          <button class="btn btn-primary" type="submit">${mviewer.tr("save")}</button>
          <button class="btn btn-outline-primary" type="button" data-close>${mviewer.tr("close")}</button>
        </footer>
      </form>
    `;

    this.element.querySelector(".style-rule-dialog__body").appendChild(panel.render());

    // Les infobulles doivent appartenir au dialog pour apparaître dans sa couche modale.
    if (window.bootstrap && window.bootstrap.Tooltip) {
      this.element.querySelectorAll('[data-bs-toggle="tooltip"]').forEach((trigger) => {
        const tooltip = window.bootstrap.Tooltip.getInstance(trigger);
        if (tooltip) tooltip.dispose();
        window.bootstrap.Tooltip.getOrCreateInstance(trigger, {
          container: this.element,
        });
      });
    }

    this.element
      .querySelectorAll("[data-close]")
      .forEach((button) => button.addEventListener("click", () => this.element.close()));

    this.element.querySelector("form").addEventListener("submit", (event) => {
      event.preventDefault();

      const symbol = panel.panels.symbol;

      if (symbol) {
        const min = symbol.element.querySelector('[name="minSize"]');

        const max = symbol.element.querySelector('[name="maxSize"]');

        max.setCustomValidity("");

        if (min && max.valueAsNumber < min.valueAsNumber) {
          max.setCustomValidity(mviewer.tr("style_editor.error.size_range"));

          max.reportValidity();

          max.addEventListener("input", () => max.setCustomValidity(""), { once: true });

          return;
        }
      }

      if (!panel.panels.scaleDenominator.validate()) return;

      onSave(readRule());

      this.element.close();
    });

    if (!this.element.isConnected) document.body.appendChild(this.element);

    this.element.showModal();
  }
}
