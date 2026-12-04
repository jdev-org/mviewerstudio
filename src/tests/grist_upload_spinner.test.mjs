import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";

const source = readFileSync(new URL("../static/js/components/grist/importGristArea/importGristArea.js", import.meta.url), "utf8");
const context = vm.createContext({ importGristArea: function () {}, mviewer: { tr: (key) => key }, getRows: (data) => data.data });
for (const name of ["prepareForLocationStep", "setFileSending", "sendFileToGrist"]) {
  const start = source.indexOf(`importGristArea.prototype.${name} = `);
  const end = source.indexOf("\n};", start) + 3;
  vm.runInContext(source.slice(start, end), context);
}

test("file upload connects confirmed batch counts to the progress component", async () => {
  const updates = [];
  const result = { docId: "doc", tableId: "table", url: "/doc" };
  context.sendParsedFileToGrist = async (data, name, doc, key, create, options) => {
    assert.equal(data.data.length, 3);
    for (const completedItems of [0, 2, 3]) options.onProgress({ completedItems });
    return result;
  };
  context.updateGristWizardNextButtonForSentTable = () => {};
  const block = new context.importGristArea();
  Object.assign(block, {
    fileVerification: { valid: true, parsedData: { data: [1, 2, 3] } },
    getFileTableName: () => "table",
    getFileDocumentName: () => "doc",
    documentNameSelect: { getValue: () => "doc" },
    fileSendingSpinner: { setProgress: (...args) => updates.push(args) },
    element: { querySelector: () => null },
  });
  assert.equal(await block.sendFileToGrist(), result);
  assert.equal(block.sentTable, result);
  assert.deepEqual(updates.map(([completed, total]) => [completed, total]), [[0, 3], [2, 3], [3, 3]]);
});

for (const failure of [null, "upload", "read"]) {
  test(`Spinner restores preview after ${failure || "success"}`, async () => {
    const block = new context.importGristArea();
    let spinnerVisible = false;
    let contentHidden = false;
    const progressMessages = [];
    let finishUpload;
    const upload = new Promise((resolve) => { finishUpload = resolve; });
    Object.assign(block, {
      activeType: "file",
      fileVerification: { parsedData: { data: [{ name: "test" }] } },
      fileSendingSpinner: {
        setVisible: (visible) => { spinnerVisible = visible; },
        setProgress: (completed, total, message) => { progressMessages.push(message); },
      },
      filePreviewContent: { classList: { toggle: (name, hidden) => { contentHidden = hidden; } } },
      sendFileToGrist: async () => {
        await upload;
        if (failure === "upload") throw new Error("Upload failed");
      },
      getSourceData: async () => {
        assert.equal(spinnerVisible, true);
        if (failure === "read") throw new Error("Read failed");
        return { rows: [{ name: "test" }], fields: ["name"] };
      },
      onColumnsChange: () => {},
    });
    const pending = block.prepareForLocationStep();
    assert.equal(spinnerVisible, true);
    assert.equal(contentHidden, true);
    assert.equal(progressMessages[0], "grist.import.upload_preparing");
    finishUpload();
    if (failure) {
      await assert.rejects(pending, /failed/);
    } else {
      await pending;
    }
    assert.equal(spinnerVisible, false);
    assert.equal(contentHidden, false);
    if (failure !== "upload") {
      assert.equal(progressMessages.at(-1), "grist.import.upload_checking");
    }
  });
}
