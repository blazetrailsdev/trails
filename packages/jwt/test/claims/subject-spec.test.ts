import { rbInspect, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { describe, expect, it } from "vitest";
import { Subject } from "../../lib/claims/subject.js";
import { InvalidSubError } from "../../lib/error.js";

describe("JWT::Claims::Subject", () => {
  const verifyBang = (
    payload: unknown = { sub: "ruby-jwt-subject" },
    expectedSubject: unknown = "ruby-jwt-subject",
  ) => new Subject({ expectedSubject }).verifyBang({ context: { payload } });

  describe("when the subject matches the expected subject", () => {
    it("passes validation", () => {
      verifyBang();
    });
  });

  describe("when the subject does not match the expected subject", () => {
    it("raises JWT::InvalidSubError", () => {
      expect(() => verifyBang({ sub: "another-subject" })).toThrow(
        new InvalidSubError("Invalid subject. Expected ruby-jwt-subject, received another-subject"),
      );
    });
  });

  describe("when the subject is a number that matches the expected subject", () => {
    it("passes validation", () => {
      verifyBang({ sub: 123 }, "123");
    });
  });

  describe("when payload does not contain a subject", () => {
    it("raises JWT::InvalidSubError", () => {
      expect(() => verifyBang({})).toThrow(
        new InvalidSubError("Invalid subject. Expected ruby-jwt-subject, received <none>"),
      );
    });
  });

  describe("when payload is not a Hash", () => {
    for (const nonHashPayload of [["x"], 42, null, "sub"]) {
      describe(`when payload is ${rbInspect(nonHashPayload)}`, () => {
        it("raises JWT::InvalidSubError", () => {
          expect(() => verifyBang(nonHashPayload, "sub")).toThrow(
            new InvalidSubError("Invalid subject. Expected sub, received <none>"),
          );
        });
      });
    }
  });

  describe("when the subject is false", () => {
    it("raises JWT::InvalidSubError naming the received value", () => {
      expect(() => verifyBang({ sub: false })).toThrow(
        new InvalidSubError("Invalid subject. Expected ruby-jwt-subject, received false"),
      );
    });
  });

  for (const blankSubject of [null, "", "  "]) {
    describe(`when the expected subject is ${rbInspect(blankSubject)}`, () => {
      describe("when payload does not contain a subject", () => {
        it("raises JWT::InvalidSubError", () => {
          expect(() => verifyBang({}, blankSubject)).toThrow(
            expect.toSatisfy(
              (e) => e instanceof InvalidSubError && /received <none>$/.test(e.message),
            ),
          );
        });
      });

      describe("when the subject is the same blank String", () => {
        it("raises JWT::InvalidSubError", () => {
          expect(() => verifyBang({ sub: rbObjAsString(blankSubject) }, blankSubject)).toThrow(
            InvalidSubError,
          );
        });
      });
    });
  }
});
