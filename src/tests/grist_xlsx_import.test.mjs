import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";
import { readGristResponse } from "../static/js/utils/grist/apiError.js";
import { requestInBatches } from "../static/js/utils/requestBatches.js";

const readerSource = readFileSync(
  new URL("../static/js/utils/grist/readUploadedFile.js", import.meta.url), "utf8"
).replace(/^import[\s\S]*?from "\.\/const.js";/, "")
  .replace("export default readUploadedFile;", "globalThis.readUploadedFile = readUploadedFile;");

async function readWorkbook(rows) {
  const context = vm.createContext({
    GRIST_TEXT_FILE_EXTENSIONS: ["csv", "txt"],
    GRIST_SPREADSHEET_FILE_EXTENSIONS: ["xlsx"],
    window: {
      readXlsxFile: async (file, options) => {
        assert.equal(file.name, "test.xlsx");
        assert.equal(options.sheets[0], 1);
        return [{ data: rows }];
      },
    },
  });
  vm.runInContext(readerSource, context);
  return context.readUploadedFile({ name: "test.xlsx" });
}

test("XLSX imports preserve cell values without PapaParse", async () => {
  const date = new Date("2026-10-28T00:00:00Z");
  const result = await readWorkbook([
    ["Nom", "Nombre", "Actif", "Code", "Date"],
    ["École", 0, false, "00123", date],
    [null, null, null, null, null],
  ]);
  assert.equal(result.valid, true);
  assert.deepEqual(Array.from(result.columns), ["Nom", "Nombre", "Actif", "Code", "Date"]);
  assert.equal(result.parsedData.data.length, 1);
  const row = result.parsedData.data[0];
  assert.equal(row.Nom, "École");
  assert.equal(row.Nombre, 0);
  assert.equal(row.Actif, false);
  assert.equal(row.Code, "00123");
  assert.equal(row.Date, date);
});

test("XLSX headers remain unique and empty workbooks are handled", async () => {
  const result = await readWorkbook([["Nom", "Nom", null], [1, 2, 3]]);
  assert.equal(Object.keys(result.parsedData.data[0]).length, 3);
  assert.deepEqual(Object.values(result.parsedData.data[0]), [1, 2, 3]);
  const empty = await readWorkbook([]);
  assert.equal(empty.columns.length, 0);
  assert.equal(empty.parsedData.data.length, 0);
});

test("Grist record values retain zero and false", () => {
  const source = readFileSync(new URL("../static/js/components/grist/importGristArea/utils.js", import.meta.url), "utf8");
  const method = source.match(/const getCellValue = ([\s\S]*?\n});/)[1];
  const getCellValue = vm.runInNewContext(`(${method})`);
  assert.equal(getCellValue({ value: 0 }, "value", 0), 0);
  assert.equal(getCellValue([false], "value", 0), false);
  assert.equal(getCellValue({ value: null }, "value", 0), "");
});

test("XLSX import declares Grist column types and serializes record payloads", async () => {
  const workbook = await readWorkbook([
    ["Nombre", "Actif", "Code", "Date", "Heure", "Mixte"],
    [0, false, "00123", new Date("2026-10-28T00:00:00Z"), new Date("2026-10-28T12:30:00Z"), 42],
    [1.5, true, "00456", null, null, "N/A"],
  ]);
  const typesSource = readFileSync(new URL("../static/js/utils/grist/importTypes.js", import.meta.url), "utf8").replaceAll("export const ", "const ");
  const sendSource = readFileSync(new URL("../static/js/components/grist/importGristArea/utils.js", import.meta.url), "utf8")
    .replace(/import[\s\S]*?from "[^"]+";/g, "")
    .replaceAll("export const ", "const ");
  let tablePayload;
  let recordPayload;
  const uploadedBatches = [];
  const response = (body) => ({ ok: true, json: async () => body });
  const context = vm.createContext({
    Date,
    readGristResponse,
    requestInBatches,
    getGristConfig: () => ({ apiUrl: "/grist" }),
    getOrCreateWorkspace: async () => "workspace",
    getWorkspaceDocsList: async () => [{ id: "doc" }],
    getDocTables: async () => response({ tables: tablePayload ? [{ id: "Test" }] : [] }),
    postTablesToDoc: async (url, docId, payload) => {
      tablePayload = payload;
      return response({});
    },
    getTableColumns: async () => response({ columns: tablePayload.tables[0].columns }),
    postRecordsToTable: async (url, docId, tableId, payload) => {
      recordPayload = JSON.parse(JSON.stringify(payload));
      uploadedBatches.push(recordPayload);
      return response({});
    },
    getGristTableUrl: () => "/doc",
  });
  vm.runInContext(`${typesSource}\n${sendSource}\nglobalThis.send = sendParsedFileToGrist;`, context);
  await context.send(workbook.parsedData, "Test", "doc", "key", false, {
    maxBatchSize: 1,
    delayMs: 0,
  });
  assert.deepEqual(uploadedBatches.map((batch) => batch.records.length), [1, 1]);
  recordPayload = { records: uploadedBatches.flatMap((batch) => batch.records) };
  assert.deepEqual(Array.from(tablePayload.tables[0].columns, (column) => column.fields.type), ["Numeric", "Bool", "Text", "Date", "DateTime:UTC", "Text"]);
  const fields = recordPayload.records[0].fields;
  assert.equal(fields.Nombre, 0);
  assert.equal(fields.Actif, false);
  assert.equal(fields.Code, "00123");
  assert.equal(fields.Date, Date.parse("2026-10-28T00:00:00Z") / 1000);
  assert.equal(fields.Heure, Date.parse("2026-10-28T12:30:00Z") / 1000);
  assert.equal(fields.Mixte, "42");
  assert.equal(recordPayload.records[1].fields.Date, null);
});
