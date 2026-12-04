import assert from "node:assert/strict";
import test from "node:test";
import { requestInBatches } from "../static/js/utils/requestBatches.js";
import { postRecordsToTable } from "../static/js/utils/grist/requests.js";
import { readGristResponse } from "../static/js/utils/grist/apiError.js";

const instant = { delayMs: 0, retryDelayMs: 0 };

function captureWaits(t) {
  const waits = [];
  t.mock.method(globalThis, "setTimeout", (resolve, delay) => {
    waits.push(delay);
    queueMicrotask(resolve);
  });
  return waits;
}

test("242340 records produce 49 sequential requests without serializing the full dataset", async () => {
  let converted = 0;
  let sent = 0;
  let active = false;
  const sizes = [];
  await requestInBatches(
    Array.from({ length: 242340 }, (_, id) => id),
    async ({ records }) => {
      assert.equal(active, false);
      active = true;
      assert.ok(converted <= sent + records.length + 1);
      await Promise.resolve();
      sizes.push(records.length);
      sent += records.length;
      active = false;
    },
    {
      ...instant,
      mapItem: (id) => {
        converted++;
        return { fields: { id } };
      },
      createPayload: (records) => ({ records }),
    }
  );
  assert.equal(sent, 242340);
  assert.equal(sizes.length, 49);
  assert.equal(sizes.at(-1), 2340);
  assert.ok(sizes.every((size) => size <= 5000));
});

test("UTF-8 byte limit includes commas and the JSON envelope at the exact boundary", async () => {
  const records = [{ fields: { text: 'é🙂"\\\n' } }, { fields: { text: "été" } }];
  const createPayload = (records) => ({ records });
  const maxBatchBytes = new TextEncoder().encode(JSON.stringify(createPayload(records))).length;
  for (const [limit, count] of [[maxBatchBytes, 1], [maxBatchBytes - 1, 2]]) {
    const bodies = [];
    await requestInBatches(records, async (payload) => bodies.push(JSON.stringify(payload)), {
      ...instant,
      createPayload,
      maxBatchBytes: limit,
    });
    assert.equal(bodies.length, count);
    assert.ok(bodies.every((body) => new TextEncoder().encode(body).length <= limit));
    assert.deepEqual(bodies.flatMap((body) => JSON.parse(body).records), records);
  }
});

test("empty input sends nothing and an oversized record is rejected before sending", async () => {
  let calls = 0;
  const send = async () => calls++;
  await requestInBatches([], send, instant);
  await assert.rejects(requestInBatches(["large"], send, { maxBatchBytes: 3 }), /Item 1 exceeds/);
  assert.equal(calls, 0);
});

test("batch size and inter-request delay are configurable", async (t) => {
  const waits = captureWaits(t);
  const batches = [];
  await requestInBatches([1, 2, 3, 4, 5], async (batch) => batches.push(batch), {
    maxBatchSize: 2,
    delayMs: 350,
  });
  assert.deepEqual(batches, [[1, 2], [3, 4], [5]]);
  assert.deepEqual(waits, [350, 350]);
});

test("429 retries the same batch with capped backoff and resets retries for the next", async (t) => {
  const waits = captureWaits(t);
  const calls = [];
  const rateLimit = Object.assign(new Error("limited"), { status: 429 });
  await requestInBatches([1, 2], async (batch) => {
    calls.push(batch);
    if ([1, 2, 3, 5].includes(calls.length)) throw rateLimit;
  }, { maxBatchSize: 1, delayMs: 250, retryDelayMs: 1000, maxRetryDelayMs: 1500 });
  assert.deepEqual(calls, [[1], [1], [1], [1], [2], [2]]);
  assert.equal(calls[0], calls[1]);
  assert.deepEqual(waits, [1000, 1500, 1500, 250, 1000]);
});

test("Grist errors preserve status and Retry-After for retrying the HTTP request", async (t) => {
  const waits = captureWaits(t);
  const previous = globalThis.mviewer;
  globalThis.mviewer = { tr: () => "API: {message}" };
  t.after(() => { globalThis.mviewer = previous; });
  let calls = 0;
  const bodies = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    bodies.push(options.body);
    calls++;
    if (calls === 1) return new Response('{"error":"limited"}', {
      status: 429, headers: { "Retry-After": "3" },
    });
    return new Response('{"records":[]}');
  });
  await requestInBatches([{ fields: { id: 1 } }], async (records) => {
    await postRecordsToTable("/grist", "doc", "table", { records }, "key").then(readGristResponse);
  });
  assert.deepEqual(waits, [3000]);
  assert.equal(bodies[0], bodies[1]);
});

test("HTTP-date Retry-After overrides the backoff", async (t) => {
  const waits = captureWaits(t);
  t.mock.method(Date, "now", () => Date.parse("2026-12-04T10:00:00Z"));
  let calls = 0;
  await requestInBatches([1], async () => {
    if (calls++ === 0) throw Object.assign(new Error("limited"), {
      status: 429,
      headers: new Headers({ "Retry-After": "Fri, 04 Dec 2026 10:00:10 GMT" }),
    });
  });
  assert.deepEqual(waits, [10000]);
});

test("exhausted retries, other HTTP errors and network errors stop subsequent batches", async (t) => {
  captureWaits(t);
  for (const error of [Object.assign(new Error("limited"), { status: 429 }),
    Object.assign(new Error("invalid"), { status: 400 }),
    Object.assign(new Error("timeout"), { status: 504 }), new TypeError("network")]) {
    let calls = 0;
    await assert.rejects(requestInBatches([1, 2], async () => {
      calls++;
      throw error;
    }, { ...instant, maxBatchSize: 1, maxRetries: 2 }), (failure) => failure === error);
    assert.equal(calls, error.status === 429 ? 3 : 1);
  }
});

test("invalid batch configuration fails before sending", async () => {
  for (const options of [{ maxBatchSize: 0 }, { maxBatchBytes: -1 }, { delayMs: NaN },
    { maxRetries: 1.5 }, { retryDelayMs: -1 }, { maxRetryDelayMs: Infinity }]) {
    await assert.rejects(requestInBatches([1], async () => assert.fail("unexpected request"), options));
  }
});

test("progress counts only confirmed records, including after a retry", async (t) => {
  captureWaits(t);
  const progress = [];
  let calls = 0;
  await requestInBatches([1, 2, 3], async () => {
    if (calls++ === 0) throw Object.assign(new Error("limited"), { status: 429 });
  }, {
    ...instant,
    maxBatchSize: 2,
    onProgress: ({ completedItems }) => progress.push(completedItems),
  });
  assert.deepEqual(progress, [0, 2, 3]);
});

test("a failed batch never advances progress", async () => {
  const progress = [];
  await assert.rejects(requestInBatches([1, 2], async ([item]) => {
    if (item === 2) throw new Error("failed");
  }, {
    ...instant,
    maxBatchSize: 1,
    onProgress: ({ completedItems }) => progress.push(completedItems),
  }), /failed/);
  assert.deepEqual(progress, [0, 1]);
});
