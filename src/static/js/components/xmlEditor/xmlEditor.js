/** XML text editor shared by configuration and style editing. */
export default class XmlEditor {
  /**
   * @param {Object} options Existing container or accessible label for a new editor.
   */
  constructor({ element, label = "XML" } = {}) {
    this.element = element || document.createElement("div");
    this.element.classList.add("xml-editor");
    if (!element) {
      this.element.innerHTML = `
        <div class="xml-editor__line-numbers" aria-hidden="true">1</div>
        <textarea class="xml-editor__textarea" spellcheck="false"></textarea>`;
    }
    this.editor = this.element.querySelector("textarea");
    this.lineNumbers = this.element.querySelector(".xml-editor__line-numbers");
    this.editor.setAttribute("aria-label", label);
    this.editor.addEventListener("input", () => this.updateLineNumbers());
    this.editor.addEventListener("scroll", () => this.syncScroll());
    this.editor.addEventListener("keydown", (event) => {
      if (event.key !== "Tab") return;
      event.preventDefault();
      const start = this.editor.selectionStart;
      const end = this.editor.selectionEnd;
      this.editor.setRangeText("  ", start, end, "end");
      this.editor.dispatchEvent(new Event("input", { bubbles: true }));
    });
    this.updateLineNumbers();
  }

  /** @returns {string} Current XML, including unfinished edits. */
  getValue() {
    return this.editor.value;
  }

  /** @param {string} value XML content to display without emitting an input event. */
  setValue(value) {
    this.editor.value = value;
    this.updateLineNumbers();
    this.syncScroll();
  }

  /** Refreshes the gutter after a user or programmatic edit. */
  updateLineNumbers() {
    const count = this.editor.value.split("\n").length;
    this.lineNumbers.textContent = Array.from({ length: count }, (_, i) => i + 1).join(
      "\n"
    );
  }

  /** Keeps the gutter aligned with the textarea. */
  syncScroll() {
    this.lineNumbers.scrollTop = this.editor.scrollTop;
  }

  /** @returns {HTMLElement} Editor container. */
  render() {
    return this.element;
  }
}
