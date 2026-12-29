/* eslint-disable @typescript-eslint/no-explicit-any */
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { include } from "@blazetrails/ruby-compat/include";
import { beforeEach, describe, expect, it } from "vitest";
import { AASM } from "../../lib/aasm.js";
import { SimpleCustomExample } from "../models/simple-custom-example.js";
import { Example } from "../support/example.js";
import "../test-helper.js";

describe("Custom AASM::Base", () => {
  describe("when aasm_with invoked with SimpleCustomExample", () => {
    let simpleCustom: any;

    beforeEach(() => {
      simpleCustom = new SimpleCustomExample();
    });

    async function subject(): Promise<void> {
      await simpleCustom.fillOutBang();
      await simpleCustom.authorise();
    }

    it("has invoked authorizable?", async () => {
      await expect(subject).toChange(() => simpleCustom.authorizableCalled, {
        from: undefined,
        to: true,
      });
    });

    it("has invoked fillable?", async () => {
      await expect(subject).toChange(() => simpleCustom.fillableCalled, {
        from: undefined,
        to: true,
      });
    });

    it("has two transition counts", async () => {
      await expect(subject).toChange(() => simpleCustom.transitionCount, {
        from: undefined,
        to: 2,
      });
    });
  });

  describe("when aasm_with invoked with non AASM::Base", () => {
    it("should raise an ArgumentError", () => {
      const subject = () =>
        class extends Example {
          static {
            include(this, AASM);

            this.aasm({ withKlass: String as any }, () => {});
          }
        };
      expect(subject).toThrow(new ArgumentError("The class String must inherit from AASM::Base!"));
    });
  });
});
