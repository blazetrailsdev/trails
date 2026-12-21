import { describe, it } from "vitest";

describe("Bulk metadata reads with network errors", () => {
  // BLOCKED: port-dalli-protocol-layer-and-drop-memjs
  it.skip("retries a single-server metadata read without applying the namespace twice", () => {});
  // BLOCKED: port-dalli-protocol-layer-and-drop-memjs
  it.skip("raises a terminal network error from a single-server metadata read", () => {});
  // BLOCKED: port-dalli-protocol-layer-and-drop-memjs
  it.skip("raises when a single-server metadata retry becomes a terminal failure", () => {});
  // BLOCKED: port-dalli-protocol-layer-and-drop-memjs
  it.skip("retries a multi-server metadata read and returns all servers results", () => {});
  // BLOCKED: port-dalli-protocol-layer-and-drop-memjs
  it.skip("raises instead of returning partial metadata when a later server fails", () => {});
  // BLOCKED: port-dalli-protocol-layer-and-drop-memjs
  it.skip("does not yield partial metadata to the block when a later server fails", () => {});
  // BLOCKED: port-dalli-protocol-layer-and-drop-memjs
  it.skip("propagates terminal failures through the CacheResult adapter", () => {});
});
