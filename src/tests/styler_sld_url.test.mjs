import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";
import StyleEditor from "../static/js/components/StyleEditor/StyleEditor.js";

function setup(t) {
  globalThis._conf = {};
  globalThis.window = { location: { origin: "https://studio.example.org" } };
  t.after(() => {
    delete globalThis._conf;
    delete globalThis.window;
  });
  const customStyle = {};
  const editor = { activeMode: "custom", customStyle, options: {} };
  return { editor, customStyle };
}

function serializeLayer(layer) {
  const source = readFileSync(new URL("../static/lib/mv.js", import.meta.url), "utf8");
  const start = source.indexOf("writeLayerNode: function");
  const end = source.indexOf(",\n\n    writeGroupNode:", start);
  const method = source.slice(start, end).replace("writeLayerNode: ", "");
  const escape = source.match(/    escapeXml: (function[\s\S]*?\n    }),/)[1];
  const context = vm.createContext({
    $: {
      each: (entries, callback) =>
        Object.entries(entries).forEach(([key, value]) => callback(key, value)),
    },
    mv: {},
  });
  vm.runInContext(
    `mv.escapeXml = ${escape}; globalThis.writeLayerNode = ${method}`,
    context
  );
  return context.writeLayerNode(layer);
}

for (const [instance, filepath, absoluteUrl] of [
  [
    "https://viewer.example.org/mviewer",
    "apps/store/id.sld",
    "https://viewer.example.org/mviewer/apps/store/id.sld",
  ],
  [
    "/mviewer/",
    "apps/org/map/styles/id.sld",
    "https://studio.example.org/mviewer/apps/org/map/styles/id.sld",
  ],
  [
    "/mviewer/",
    "apps/org/map/styles/id.sld?x=1&y=2",
    "https://studio.example.org/mviewer/apps/org/map/styles/id.sld?x=1&y=2",
  ],
  [
    "https://viewer.example.org/mviewer/",
    "/styles/id.sld",
    "https://viewer.example.org/styles/id.sld",
  ],
  [
    "/mviewer/",
    "https://styles.example.org/id.sld",
    "https://styles.example.org/id.sld",
  ],
]) {
  for (const type of ["wms", undefined, "csv"]) {
    test(`Custom SLD URL in XML for ${type}: ${instance}, ${filepath}`, async (t) => {
      const { editor, customStyle } = setup(t);
      globalThis._conf.mviewer_instance = instance;
      customStyle.save = async () => ({
        configuration: {},
        geoStylerStyle: {},
        styleId: "id",
        sld: { filepath },
        json: { filepath: "id.json" },
      });
      const layer = { id: "points", name: "Points", type, url: "https://host/wms" };
      await StyleEditor.prototype.saveToLayer.call(editor, layer, "Points", "map");
      const expectedUrl = type === "csv" ? filepath : absoluteUrl;
      assert.equal(layer.sld, expectedUrl);
      assert.equal(editor.options.sld, expectedUrl);
      const xml = serializeLayer(layer);
      assert.ok(xml.includes(`sld="${expectedUrl.replaceAll("&", "&amp;")}"`));
    });
  }
}
