import "./spec-helper.js";
import { describe, expect, it } from "vitest";

import { Configuration } from "../lib/index.js";

describe("Rack::Attack::Configuration", () => {
  const subject = () => new Configuration();

  describe("attributes", () => {
    it("exposes the safelists attribute", () => {
      expect(subject().safelists).toEqual({});
    });

    it("exposes the blocklists attribute", () => {
      expect(subject().blocklists).toEqual({});
    });

    it("exposes the throttles attribute", () => {
      expect(subject().throttles).toEqual({});
    });

    it("exposes the tracks attribute", () => {
      expect(subject().tracks).toEqual({});
    });

    it("exposes the anonymous_blocklists attribute", () => {
      expect(subject().anonymousBlocklists).toEqual([]);
    });

    it("exposes the anonymous_safelists attribute", () => {
      expect(subject().anonymousSafelists).toEqual([]);
    });
  });
});
