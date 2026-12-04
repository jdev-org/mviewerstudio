/** Default JSON batch settings; durations are expressed in milliseconds. */
export const REQUEST_BATCH_DEFAULTS = {
  maxBatchSize: 5000,
  // Respect Grist's documented 1 MB limit per request body.
  maxBatchBytes: 1000000,
  delayMs: 250,
  // Additional attempts after the initial batch request.
  maxRetries: 5,
  retryDelayMs: 1000,
  maxRetryDelayMs: 30000,
};
