import { describe, expect, it } from "vitest";
import { MimeType } from "@blazetrails/actionpack";
import {
  EmberConstraint,
  type ConstraintRequest,
} from "@blazetrails/ember-cli-trails/ember-constraint";

describe("EmberCli::EmberConstraint", () => {
  describe("#matches?", () => {
    describe('when the format is "html"', () => {
      describe("when the request path is for a Trails active storage file", () => {
        it("returns a falsey value", () => {
          const constraint = new EmberConstraint();
          const request = buildHtmlRequest("/trails/active_storage");

          expect(constraint.matches(request)).toBeFalsy();
        });
      });

      describe("when the request path is for a Trails info page", () => {
        it("returns a falsey value", () => {
          const constraint = new EmberConstraint();
          const request = buildHtmlRequest("/trails/info");

          expect(constraint.matches(request)).toBeFalsy();
        });
      });

      describe("when the request path is not for a Trails info page", () => {
        it("returns a truthy value", () => {
          const constraint = new EmberConstraint();
          const request = buildHtmlRequest("/foo");

          expect(constraint.matches(request)).toBeTruthy();
        });
      });
    });

    describe(`when the format isn't "html"`, () => {
      it("return false", () => {
        const constraint = new EmberConstraint();
        const request = buildJsonRequest();

        expect(constraint.matches(request)).toBeFalsy();
      });
    });
  });

  function buildRequest({
    format,
    fullpath = "ignored",
  }: {
    format: string | null;
    fullpath?: string;
  }): ConstraintRequest {
    return { format: () => (format ? new MimeType(format) : null), fullpath };
  }

  function buildHtmlRequest(fullpath: string): ConstraintRequest {
    return buildRequest({ format: "text/html", fullpath });
  }

  function buildJsonRequest(): ConstraintRequest {
    return buildRequest({ format: "application/json" });
  }
});
