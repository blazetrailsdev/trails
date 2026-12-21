import { describe, it } from "vitest";
import { rbInspect } from "@blazetrails/ruby-compat/object";

describe("requests larger than the socket buffer", () => {
  // BLOCKED: dalli-port-large-multi-get-and-lost-server-integration-tests
  it.skip("returns every value from get_multi", () => {});
  // BLOCKED: dalli-port-large-multi-get-and-lost-server-integration-tests
  it.skip("returns every value from get_multi_with_metadata", () => {});
  // BLOCKED: dalli-port-large-multi-get-and-lost-server-integration-tests
  it.skip("returns every value from get_multi_cas", () => {});
  // BLOCKED: dalli-port-large-multi-get-and-lost-server-integration-tests
  it.skip("returns every value from get_multi_cas when the request fits the send buffer", () => {});
  // BLOCKED: dalli-port-large-multi-get-and-lost-server-integration-tests
  it.skip("returns every value from get_multi_cas when the keys are sent in chunks", () => {});
  // BLOCKED: dalli-port-large-multi-get-and-lost-server-integration-tests
  it.skip("deletes every key with delete_multi, missing or not", () => {});
  // BLOCKED: dalli-port-large-multi-get-and-lost-server-integration-tests
  it.skip("works over TCP with a small send buffer", () => {});
  // BLOCKED: dalli-port-large-multi-get-and-lost-server-integration-tests
  it.skip("sends large values and small ones together over TCP with a small send buffer", () => {});
  // BLOCKED: dalli-port-large-multi-get-and-lost-server-integration-tests
  it.skip("doesn't keep a large value's String after set returns", () => {});
  // BLOCKED: dalli-port-large-multi-get-and-lost-server-integration-tests
  it.skip("works over TLS with a small send buffer", () => {});

  describe("from a server that sends but never reads the request", () => {
    for (const pause of [0.01, null]) {
      // BLOCKED: dalli-port-large-multi-get-and-lost-server-integration-tests
      it.skip(`fails after socket_timeout without sending, as a blocking write does (pause ${rbInspect(pause)})`, () => {});
    }

    // BLOCKED: dalli-port-large-multi-get-and-lost-server-integration-tests
    it.skip("fails on bytes that are no reply", () => {});
    // BLOCKED: dalli-port-large-multi-get-and-lost-server-integration-tests
    it.skip("fails on more replies than it was sent requests", () => {});
    // BLOCKED: dalli-port-large-multi-get-and-lost-server-integration-tests
    it.skip("fails on more replies than requests while a large value is sent", () => {});
    // BLOCKED: dalli-port-large-multi-get-and-lost-server-integration-tests
    it.skip("fails on a value larger than max_response_bytes", () => {});
  });
});
