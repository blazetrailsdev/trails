import { afterEach, describe, expect, it } from "vitest";
import "../spec-helper.js";
import { PaperTrail } from "@blazetrails/paper-trail";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { Widget } from "../dummy-app/app/models.js";

const { Request } = PaperTrail;

function raising(subject: () => unknown, block: (e: Error) => void): () => unknown {
  return () => {
    try {
      return subject();
    } catch (e) {
      block(e as Error);
      throw e;
    }
  };
}

describe("Request", { meta: { versioning: true } }, () => {
  describe(".enabled_for_model?", () => {
    it("returns true", () => {
      expect(PaperTrail.request().isEnabledForModel(Widget)).toBe(true);
    });
  });

  describe(".disable_model", () => {
    afterEach(() => {
      PaperTrail.request().enableModel(Widget);
    });

    it("sets enabled_for_model? to false", () => {
      expect(PaperTrail.request().isEnabledForModel(Widget)).toBe(true);
      PaperTrail.request().disableModel(Widget);
      expect(PaperTrail.request().isEnabledForModel(Widget)).toBe(false);
    });
  });

  describe(".enabled_for_model", () => {
    afterEach(() => {
      PaperTrail.request().enableModel(Widget);
    });

    it("sets enabled_for_model? to true", () => {
      PaperTrail.request().enabledForModel(Widget, false);
      expect(PaperTrail.request().isEnabledForModel(Widget)).toBe(false);
      PaperTrail.request().enabledForModel(Widget, true);
      expect(PaperTrail.request().isEnabledForModel(Widget)).toBe(true);
    });
  });

  describe(".enabled?", () => {
    it("returns true", () => {
      expect(PaperTrail.request().isEnabled()).toBe(true);
    });
  });

  describe(".enabled=", () => {
    afterEach(() => {
      PaperTrail.request().enabled = true;
    });

    it("sets enabled? to true", () => {
      PaperTrail.request().enabled = true;
      expect(PaperTrail.request().isEnabled()).toBe(true);
      PaperTrail.request().enabled = false;
      expect(PaperTrail.request().isEnabled()).toBe(false);
    });
  });

  describe(".controller_info", () => {
    it("returns an empty hash", () => {
      expect(PaperTrail.request().controllerInfo).toEqual({});
    });
  });

  describe(".controller_info=", () => {
    afterEach(() => {
      PaperTrail.request().controllerInfo = {};
    });

    it("sets controller_info", () => {
      PaperTrail.request().controllerInfo = { foo: "bar" };
      expect(PaperTrail.request().controllerInfo).toEqual({ foo: "bar" });
    });
  });

  describe(".enable_model", () => {
    afterEach(() => {
      PaperTrail.request().enableModel(Widget);
    });

    it("sets enabled_for_model? to true", () => {
      PaperTrail.request().disableModel(Widget);
      expect(PaperTrail.request().isEnabledForModel(Widget)).toBe(false);
      PaperTrail.request().enableModel(Widget);
      expect(PaperTrail.request().isEnabledForModel(Widget)).toBe(true);
    });
  });

  describe(".whodunnit", () => {
    describe("when set to a proc", () => {
      it("evaluates the proc each time a version is made", () => {
        let callCount = 0;
        Request.whodunnit = () => (callCount += 1);
        expect(Request.whodunnit).toBe(1);
        expect(Request.whodunnit).toBe(2);
      });
    });

    describe("when set to a primtive value", () => {
      it("returns the primitive value", () => {
        Request.whodunnit = "some_whodunnit";
        expect(Request.whodunnit).toBe("some_whodunnit");
      });
    });
  });

  describe(".with", () => {
    describe("with a block given", () => {
      describe("with all allowed options", () => {
        it("sets options only for the block passed", () => {
          Request.whodunnit = "some_whodunnit";
          Request.enabledForModel(Widget, true);

          Request.with({ whodunnit: "foo", enabledForWidget: false }, () => {
            expect(Request.whodunnit).toBe("foo");
            expect(Request.isEnabledForModel(Widget)).toBe(false);
          });
          expect(Request.whodunnit).toBe("some_whodunnit");
          expect(Request.isEnabledForModel(Widget)).toBe(true);
        });

        it("sets options only for the current thread", async () => {
          Request.whodunnit = "some_whodunnit";
          Request.enabledForModel(Widget, true);

          await Request.with({ whodunnit: "foo", enabledForWidget: false }, async () => {
            expect(Request.whodunnit).toBe("foo");
            expect(Request.isEnabledForModel(Widget)).toBe(false);
            await new Thread(() => {
              expect(Request.whodunnit).toBeNull();
            }).join();
            await new Thread(() => {
              expect(Request.isEnabledForModel(Widget)).toBe(true);
            }).join();
          });
          expect(Request.whodunnit).toBe("some_whodunnit");
          expect(Request.isEnabledForModel(Widget)).toBe(true);
        });
      });

      describe("with some invalid options", () => {
        it("raises an invalid option error", () => {
          const subject = () =>
            Request.with({ whodunnit: "blah", invalid_option: "foo" } as never, () => {
              throw new Error("This block should not be reached");
            });

          expect(
            raising(subject, (e) => {
              expect(e.message).toBe("Invalid option: invalid_option");
            }),
          ).toThrow(PaperTrail.InvalidOption);
        });
      });

      describe("with all invalid options", () => {
        it("raises an invalid option error", () => {
          const subject = () =>
            Request.with({ invalid_option: "foo", other_invalid_option: "blah" } as never, () => {
              throw new Error("This block should not be reached");
            });

          expect(
            raising(subject, (e) => {
              expect(e.message).toBe("Invalid option: invalid_option");
            }),
          ).toThrow(PaperTrail.InvalidOption);
        });
      });
    });
  });
});
