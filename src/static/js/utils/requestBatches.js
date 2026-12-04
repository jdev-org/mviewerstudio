import { REQUEST_BATCH_DEFAULTS } from "./requestBatches/constants.js";

/**
 * Wait without blocking the browser interface.
 * @param {number} delayMs Pause duration in milliseconds.
 * @returns {Promise<void>} Resolves when the pause ends.
 */
const wait = (delayMs) => new Promise((resolve) => setTimeout(resolve, delayMs));

/**
 * Read Retry-After as seconds or an HTTP date supplied by the API.
 * @param {Error} error HTTP error carrying response headers.
 * @returns {number} Minimum server-requested wait in milliseconds.
 */
const getRetryAfterMs = (error) => {
  if (!error.headers) return 0;
  const value = error.headers.get("Retry-After");
  if (!value) return 0;
  const seconds = parseFloat(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(value);
  if (Number.isNaN(date)) return 0;
  return Math.max(0, date - Date.now());
};

/**
 * Send a batch, retrying only explicit HTTP 429 errors.
 * Network failures are not retried: the server may already have created
 * the records, so sending them again could create duplicates.
 * @param {*} payload Request body containing the batch.
 * @param {Function} sendBatch Async callback throwing errors with an HTTP status.
 * @param {Object} options Timing and retry settings.
 * @returns {Promise<void>} Resolves after the batch succeeds.
 */
const sendWithRetry = async (payload, sendBatch, options) => {
  let retries = 0;
  while (true) {
    try {
      await sendBatch(payload);
      return;
    } catch (error) {
      if (error.status !== 429 || retries >= options.maxRetries) throw error;
      // Double the wait after each failure, up to the configured cap.
      const backoff = Math.min(
        options.retryDelayMs * 2 ** retries,
        options.maxRetryDelayMs
      );
      // Retry-After may require a longer wait than the local cap.
      await wait(Math.max(options.delayMs, backoff, getRetryAfterMs(error)));
      retries += 1;
    }
  }
};

/**
 * Convert and send JSON items in bounded batches, preserving their order.
 * Only the current batch is built in memory, with at most one lookahead item.
 * Successful batches remain applied if a later batch fails.
 * @param {Iterable<*>} items Source items consumed in their original order.
 * @param {Function} sendBatch Async callback receiving a batch payload.
 * It must throw on HTTP errors and finish reading the response before resolving.
 * @param {Object} [options] Overrides for REQUEST_BATCH_DEFAULTS.
 * @param {number} [options.maxBatchSize=5000] Maximum items per request.
 * @param {number} [options.maxBatchBytes=1000000] Maximum JSON body size in UTF-8 bytes.
 * @param {number} [options.delayMs=250] Wait between successful requests, in milliseconds.
 * @param {number} [options.maxRetries=5] Additional attempts after HTTP 429.
 * @param {number} [options.retryDelayMs=1000] Initial retry wait in milliseconds.
 * @param {number} [options.maxRetryDelayMs=30000] Exponential backoff cap in milliseconds.
 * A longer Retry-After takes precedence.
 * @param {Function} [options.mapItem] Convert one source item to a JSON record.
 * @param {Function} [options.createPayload] Fixed JSON envelope around the array,
 * e.g. records => ({records}). Defaults to the array itself.
 * This function must preserve the array items without transforming them.
 * @param {Function} [options.onProgress] Receives {completedItems} initially and
 * after each successful batch. Retried requests never advance this count.
 * @returns {Promise<void>} Resolves after all batches succeed. Empty input sends none.
 * @throws {Error} Invalid settings, an oversized item, or a request failure.
 */
export const requestInBatches = async (items, sendBatch, options = {}) => {
  const settings = { ...REQUEST_BATCH_DEFAULTS, ...options };
  // Reject invalid limits before starting any partial uploads.
  for (const key of ["maxBatchSize", "maxBatchBytes"]) {
    if (!Number.isInteger(settings[key]) || settings[key] <= 0) {
      throw new Error(`${key} must be a positive integer`);
    }
  }
  for (const key of ["delayMs", "maxRetries", "retryDelayMs", "maxRetryDelayMs"]) {
    if (!Number.isFinite(settings[key]) || settings[key] < 0) {
      throw new Error(`${key} must be a non-negative number`);
    }
  }
  if (!Number.isInteger(settings.maxRetries)) {
    throw new Error("maxRetries must be an integer");
  }
  const mapItem = settings.mapItem || ((item) => item);
  const createPayload = settings.createPayload || ((batch) => batch);
  const encoder = new TextEncoder();
  // The empty envelope includes array brackets and any JSON property names.
  // Accented characters and emojis use multiple UTF-8 bytes.
  const envelopeBytes = encoder.encode(JSON.stringify(createPayload([]))).length;
  let batch = [];
  let batchBytes = envelopeBytes;
  let sentBatch = false;
  let index = 0;
  let completedItems = 0;
  const reportProgress = () => {
    if (settings.onProgress) settings.onProgress({ completedItems });
  };
  reportProgress();
  const send = async () => {
    // Do not wait before the first request or after the last one.
    if (sentBatch) await wait(settings.delayMs);
    await sendWithRetry(createPayload(batch), sendBatch, settings);
    sentBatch = true;
    // Count only confirmed batches, after all retry handling has completed.
    completedItems += batch.length;
    reportProgress();
  };

  for (const item of items) {
    // Convert and measure one item at a time to avoid serializing the entire source.
    const record = mapItem(item, index);
    const recordBytes = encoder.encode(JSON.stringify(record)).length;
    if (envelopeBytes + recordBytes > settings.maxBatchBytes) {
      // An oversized individual item cannot fit in any batch.
      throw new Error(
        `Item ${index + 1} exceeds maxBatchBytes (${settings.maxBatchBytes})`
      );
    }
    const separatorBytes = batch.length > 0 ? 1 : 0;
    // The comma between items also counts toward the JSON size.
    // Send the current batch before adding an item that would exceed either limit.
    if (
      batch.length > 0 &&
      (batch.length >= settings.maxBatchSize ||
        batchBytes + separatorBytes + recordBytes > settings.maxBatchBytes)
    ) {
      // Await completion to keep only one request active at a time.
      await send();
      batch = [];
      batchBytes = envelopeBytes;
    }
    if (batch.length > 0) batchBytes += 1;
    batch.push(record);
    batchBytes += recordBytes;
    index += 1;
  }
  // Send remaining items without creating a request for empty input.
  if (batch.length > 0) await send();
};
