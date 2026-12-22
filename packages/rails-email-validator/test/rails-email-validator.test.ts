import { beforeEach, describe, expect, it, vi } from "vitest";
import { Validations } from "@blazetrails/activemodel/validations";
import type * as Validates from "@blazetrails/activemodel/validations/validates";
import { include, type Extended } from "@blazetrails/activesupport";
import "../lib/trails-email-validator.js";

vi.mock("node:dns/promises", () => ({
  resolveMx: async (domain: string) => {
    if (domain === "marco-scholl.de") return [{ exchange: "mx.marco-scholl.de", priority: 10 }];
    throw Object.assign(new Error(`queryMx ENOTFOUND ${domain}`), { code: "ENOTFOUND" });
  },
}));

describe("EmailValidator", () => {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unsafe-declaration-merging
  interface ValidateEmail extends Validations {}
  // eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
  class ValidateEmail {
    declare static validates: Extended<typeof Validates>["validates"];

    email: unknown = null;

    static {
      include(this, Validations);
    }
  }

  let object: ValidateEmail;

  describe("default email validation", () => {
    beforeEach(() => {
      class ValidateDefaultEmail extends ValidateEmail {
        static {
          this.validates("email", { email: true });
        }
      }
      object = new ValidateDefaultEmail();
    });

    describe("email validation with valid mx host", () => {
      it("should validate without errors", async () => {
        for (const email of ["test@marco-scholl.de"]) {
          object.email = email;
          expect(await object.isValid()).toBeTruthy();
        }
      });
    });

    describe("email validation with invalid mx host", () => {
      it("should validate with errors", async () => {
        for (const email of ["test@invalidmx.marco-scholl.de"]) {
          object.email = email;
          expect(await object.isValid()).toBeFalsy();
        }
      });
    });
  });

  describe("email vaildation with disabled mx check", () => {
    beforeEach(() => {
      class ValidateEmailWithoutMx extends ValidateEmail {
        static {
          this.validates("email", { email: { validateMx: false } });
        }
      }
      object = new ValidateEmailWithoutMx();
    });

    describe("valid email validation", () => {
      it("should validate without errors", async () => {
        for (const email of [
          null,
          "",
          " ",
          "test@example.net",
          "test@sub1.example.net",
          "test@sub1.example.co.uk",
          "test@sub2.sub1.example.net",
          "test@sub2.sub1.example.tttttttt",
        ]) {
          object.email = email;
          expect(await object.isValid()).toBeTruthy();
        }
      });
    });

    describe("invalid email validation", () => {
      it("should validate with errors", async () => {
        for (const email of [
          1.2,
          1,
          "email",
          "test@localhost",
          "müller@example.net",
          "test@example.net..",
          "comma,@example.net",
          ".dot@example.net",
          "dot.@example.net",
        ]) {
          object.email = email;
          expect(await object.isValid()).toBeFalsy();
        }
      });
    });

    describe("valid email validation with idn domains", () => {
      it("should validate without errors", async () => {
        for (const email of [
          "mueller@müller.de",
          "test@räksmörgås.nu",
          "test@sub1.räksmörgås.nu",
          "test@xn--rksmrgs-5wao1o.nu",
          "test@sub1.xn--rksmrgs-5wao1o.nu",
        ]) {
          object.email = email;
          expect(await object.isValid()).toBeTruthy();
        }
      });
    });
  });

  describe("email vaildation with disabled idn support", () => {
    beforeEach(() => {
      class ValidateEmailDisabledIdm extends ValidateEmail {
        static {
          this.validates("email", { email: { allowIdn: false } });
        }
      }
      object = new ValidateEmailDisabledIdm();
    });

    describe("valid email with idn domain", () => {
      it("should validate with errors", async () => {
        for (const email of [
          "mueller@müller.de",
          "test@räksmörgås.nu",
          "test@sub1.räksmörgås.nu",
          "test@xn--rksmrgs-5wao1o.nu",
          "test@sub1.xn--rksmrgs-5wao1o.nu",
        ]) {
          object.email = email;
          expect(await object.isValid()).toBeFalsy();
        }
      });
    });
  });
});
