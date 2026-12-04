import assert from "node:assert/strict";
import test from "node:test";
import SpinnerGrow from "../static/js/components/spinnergrow/spinnergrow.js";

function setupDocument(t) {
  const previous = globalThis.document;
  globalThis.document = {
    createElement: () => ({
      children: [],
      attributes: {},
      classList: { add() {}, toggle() {} },
      style: { setProperty() {}, removeProperty() {} },
      setAttribute(key, value) { this.attributes[key] = value; },
      removeAttribute(key) { delete this.attributes[key]; },
      append(...children) { this.children.push(...children); },
      replaceChildren(...children) { this.children = children; },
    }),
  };
  t.after(() => { globalThis.document = previous; });
}

test("spinner keeps its existing display when progress is not enabled", (t) => {
  setupDocument(t);
  const spinner = new SpinnerGrow({ label: "Loading" });
  const element = spinner.render();
  spinner.setProgress(5, 10);
  assert.equal(spinner.progressElement, null);
  assert.equal(element.children.length, 2);
  assert.equal(spinner.labelElement.className, "visually-hidden");
  spinner.setLabel("Still loading");
  assert.equal(spinner.labelElement.textContent, "Still loading");
});

test("optional spinner progress updates without restarting animation and survives rendering", (t) => {
  setupDocument(t);
  const spinner = new SpinnerGrow({ showProgress: true });
  spinner.setProgress(5000, 10000, "Uploading records");
  const element = spinner.render();
  const animatedElement = spinner.getSpinner();
  assert.equal(spinner.progressElement.textContent, "50%");
  assert.equal(spinner.labelElement.textContent, "Uploading records");
  assert.equal(animatedElement.attributes["aria-hidden"], "true");
  assert.equal(element.children[1].attributes.role, "status");
  spinner.setProgress(9999, 10000);
  assert.equal(spinner.progressElement.textContent, "99%");
  assert.equal(spinner.getSpinner(), animatedElement);
  assert.equal(spinner.labelElement.textContent, "Uploading records");
  spinner.setProgress(10000, 10000, "Checking data");
  assert.equal(spinner.progressElement.textContent, "100%");
  assert.equal(spinner.render(), element);
  assert.equal(spinner.progressElement.textContent, "100%");
  assert.equal(spinner.labelElement.textContent, "Checking data");
  spinner.setProgress(0, 0, "Preparing upload");
  assert.equal(spinner.progressElement.textContent, "0%");
  spinner.setProgress(-1, 10);
  assert.equal(spinner.progressElement.textContent, "0%");
  spinner.setProgress(11, 10);
  assert.equal(spinner.progressElement.textContent, "100%");
});
