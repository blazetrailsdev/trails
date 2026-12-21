import { describe, it } from "vitest";

describe("Bulk metadata reads with network errors", () => {
  // BLOCKED: dalli-exclude-wire-layer-from-parity
  it.skip("retries a single-server metadata read without applying the namespace twice", () => {});
  // BLOCKED: dalli-exclude-wire-layer-from-parity
  it.skip("raises a terminal network error from a single-server metadata read", () => {});
  // BLOCKED: dalli-exclude-wire-layer-from-parity
  it.skip("raises when a single-server metadata retry becomes a terminal failure", () => {});
  // BLOCKED: dalli-exclude-wire-layer-from-parity
  it.skip("retries a multi-server metadata read and returns all servers results", () => {});
  // BLOCKED: dalli-exclude-wire-layer-from-parity
  it.skip("raises instead of returning partial metadata when a later server fails", () => {});
  // BLOCKED: dalli-exclude-wire-layer-from-parity
  it.skip("does not yield partial metadata to the block when a later server fails", () => {});
  // BLOCKED: dalli-exclude-wire-layer-from-parity
  it.skip("propagates terminal failures through the CacheResult adapter", () => {});
});
