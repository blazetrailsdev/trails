import { describe, expect, it } from "vitest";
import { FakeClient } from "../lib/fake-client.js";
import "./spec-helper.js";

describe("FakeClient", () => {
  describe("#get", () => {
    const setup = () => {
      const client = new FakeClient();
      return { client, credential1: client.create(), credential2: client.create() };
    };

    it("returns the first matching credential when allow_credentials is nil", () => {
      const { client, credential1 } = setup();
      const assertion = client.get();
      expect(assertion["id"]).toEqual(credential1["id"]);
    });

    it("returns the matching credential when allow_credentials is passed", () => {
      const { client, credential2 } = setup();
      const allowCredentials = [credential2["id"]];
      const assertion = client.get({ allowCredentials });
      expect(assertion["id"]).toEqual(credential2["id"]);
    });

    it("raises an error when no matching allow_credential can be found", () => {
      const { client } = setup();
      const allowCredentials = ["YWJj"];
      expect(() => client.get({ allowCredentials })).toThrow(
        /No matching credentials \(allowed=\["abc"\]\) found for RP/,
      );
    });
  });
});
