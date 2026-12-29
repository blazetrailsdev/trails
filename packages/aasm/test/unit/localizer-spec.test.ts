/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it } from "vitest";
import { LocalizerTestModel } from "../models/active-record/localizer-test-model.js";
import { useTranslations } from "../support/locales.js";
import { loadSchema } from "../support/schema.js";
import "../test-helper.js";

loadSchema(LocalizerTestModel);

describe("new style", () => {
  useTranslations("en", "localizer-test-model-new-style");

  let fooOpened: any;
  let fooClosed: any;

  beforeEach(() => {
    fooOpened = new LocalizerTestModel();
    fooClosed = new LocalizerTestModel();
    fooClosed.aasm_state = "closed";
  });

  describe("aasm.human_state", () => {
    it("should return translated state value", () => {
      expect(fooOpened.aasm().humanState).toBe("It's open now!");
    });

    it("should return humanized value if not localized", () => {
      expect(fooClosed.aasm().humanState).toBe("Closed");
    });
  });

  describe("aasm.human_event_name", () => {
    describe("with event name", () => {
      it("should return translated event name", () => {
        expect(LocalizerTestModel.aasm().humanEventName("close")).toBe("Let's close it!");
      });

      it("should return humanized event name", () => {
        expect(LocalizerTestModel.aasm().humanEventName("open")).toBe("Open");
      });
    });

    describe("with event object", () => {
      it("should return translated event name", () => {
        const event = LocalizerTestModel.aasm().events.find((e) => e.name === "close")!;

        expect(LocalizerTestModel.aasm().humanEventName(event)).toBe("Let's close it!");
      });

      it("should return humanized event name", () => {
        const event = LocalizerTestModel.aasm().events.find((e) => e.name === "open")!;

        expect(LocalizerTestModel.aasm().humanEventName(event)).toBe("Open");
      });
    });
  });
});

describe("deprecated style", () => {
  useTranslations("en", "localizer-test-model-deprecated-style");

  let fooOpened: any;
  let fooClosed: any;

  beforeEach(() => {
    fooOpened = new LocalizerTestModel();
    fooClosed = new LocalizerTestModel();
    fooClosed.aasm_state = "closed";
  });

  describe("aasm.human_state", () => {
    it("should return translated state value", () => {
      expect(fooOpened.aasm().humanState).toBe("It's open now!");
    });

    it("should return humanized value if not localized", () => {
      expect(fooClosed.aasm().humanState).toBe("Closed");
    });
  });

  describe("aasm.human_event_name", () => {
    describe("with event name", () => {
      it("should return translated event name", () => {
        expect(LocalizerTestModel.aasm().humanEventName("close")).toBe("Let's close it!");
      });

      it("should return humanized event name", () => {
        expect(LocalizerTestModel.aasm().humanEventName("open")).toBe("Open");
      });
    });

    describe("with event object", () => {
      it("should return translated event name", () => {
        const event = LocalizerTestModel.aasm().events.find((e) => e.name === "close")!;

        expect(LocalizerTestModel.aasm().humanEventName(event)).toBe("Let's close it!");
      });

      it("should return humanized event name", () => {
        const event = LocalizerTestModel.aasm().events.find((e) => e.name === "open")!;

        expect(LocalizerTestModel.aasm().humanEventName(event)).toBe("Open");
      });
    });
  });
});
