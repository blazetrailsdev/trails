import { describe, it } from "vitest";

describe("Bulk metadata reads with network errors", () => {
  // BLOCKED: dalli-client-get-with-metadata-partial
  it.skip("retries a single-server metadata read without applying the namespace twice", () => {});
  // BLOCKED: dalli-client-get-with-metadata-partial
  it.skip("raises a terminal network error from a single-server metadata read", () => {});
  // BLOCKED: dalli-client-get-with-metadata-partial
  it.skip("raises when a single-server metadata retry becomes a terminal failure", () => {});
  // BLOCKED: dalli-client-get-with-metadata-partial
  it.skip("retries a multi-server metadata read and returns all servers results", () => {});
  // BLOCKED: dalli-client-get-with-metadata-partial
  it.skip("raises instead of returning partial metadata when a later server fails", () => {});
  // BLOCKED: dalli-client-get-with-metadata-partial
  it.skip("does not yield partial metadata to the block when a later server fails", () => {});
  // BLOCKED: dalli-client-get-with-metadata-partial
  it.skip("propagates terminal failures through the CacheResult adapter", () => {});
});
