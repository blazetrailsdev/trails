import { describe, it } from "vitest";

const operations = [
  "get_multi",
  "get_multi_cas",
  "get_multi_with_metadata",
  "get_multi_with_metadata_result",
  "set_multi",
  "delete_multi",
];
const writes = ["set_multi", "delete_multi"];

describe("Multi-key operations when a server stops while connected", () => {
  for (const name of operations) {
    const write = writes.includes(name);

    // BLOCKED: dalli-port-large-multi-get-and-lost-server-integration-tests
    it.skip(`${name} raises when its only server stops while connected`, () => {});
    // BLOCKED: dalli-port-large-multi-get-and-lost-server-integration-tests
    it.skip(`${name} raises when one of its servers stops while connected`, () => {});
    // BLOCKED: dalli-port-large-multi-get-and-lost-server-integration-tests
    it.skip(`${name} ${write ? "raises RingError" : "leaves the keys out"} with failover when its only server stops`, () => {});
    // BLOCKED: dalli-port-large-multi-get-and-lost-server-integration-tests
    it.skip(`${name} moves the stopped server's keys elsewhere with failover`, () => {});
    // BLOCKED: dalli-port-large-multi-get-and-lost-server-integration-tests
    it.skip(`${name} ${write ? "raises RingError for" : "skips"} a server that was down before it started`, () => {});
  }

  // BLOCKED: dalli-port-large-multi-get-and-lost-server-integration-tests
  it.skip("set_multi writes the keys that have a server before raising RingError", () => {});
  // BLOCKED: dalli-port-large-multi-get-and-lost-server-integration-tests
  it.skip("delete_multi deletes the keys that have a server before raising RingError", () => {});
  // BLOCKED: dalli-port-large-multi-get-and-lost-server-integration-tests
  it.skip("reads the surviving server and misses the moved keys with failover", () => {});
  // BLOCKED: dalli-port-large-multi-get-and-lost-server-integration-tests
  it.skip("writes the moved keys to the surviving server with failover", () => {});
  // BLOCKED: dalli-port-large-multi-get-and-lost-server-integration-tests
  it.skip("does not yield a partial batch from get_multi_with_metadata", () => {});
  // BLOCKED: dalli-port-large-multi-get-and-lost-server-integration-tests
  it.skip("still retries a transient error when another server was down from the start", () => {});
  // BLOCKED: dalli-port-large-multi-get-and-lost-server-integration-tests
  it.skip("reads from a restarted server once it is back", () => {});
});
