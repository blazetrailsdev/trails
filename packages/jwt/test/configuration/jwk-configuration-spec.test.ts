import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { describe, expect, it } from "vitest";
import { JwkConfiguration } from "../../lib/configuration/jwk-configuration.js";
import { Thumbprint } from "../../lib/jwk/thumbprint.js";

describe("JWT::Configuration::JwkConfiguration", () => {
  describe(".kid_generator_type=", () => {
    describe("when invalid value is passed", () => {
      it("raises ArgumentError", () => {
        const subject = new JwkConfiguration();
        expect(() => {
          subject.kidGeneratorType = "foo";
        }).toThrow(new ArgumentError("foo is not a valid kid generator type."));
      });
    });

    describe("when valid value is passed", () => {
      it("sets the generator matching the value", () => {
        const subject = new JwkConfiguration();
        subject.kidGeneratorType = "rfc7638Thumbprint";
        expect(subject.kidGenerator).toBe(Thumbprint);
      });
    });
  });
});
