import { afterEach, describe, expect, it, vi } from "vitest";
import "../spec-helper.js";
import { HasManyReflection } from "@blazetrails/activerecord";
import { PaperTrail } from "@blazetrails/paper-trail";
import { ApplicationRecord } from "../dummy-app/app/models.js";

describe("ModelConfig", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("has_paper_trail", () => {
    it("raises when called multiple times", () => {
      const klass = class extends ApplicationRecord {
        static {
          this.hasPaperTrail();
        }
      };

      expect(() => klass.hasPaperTrail()).toThrow(
        new PaperTrail.Error("has_paper_trail must be called only once"),
      );
    });

    describe("versions:", () => {
      it("name can be passed instead of an options hash", () => {
        const warn = vi.spyOn(PaperTrail.deprecator(), "warn").mockReturnValue(null as never);
        const klass = class extends ApplicationRecord {
          static {
            this.hasPaperTrail({ versions: "drafts" });
          }
        };
        expect(klass.reflectOnAssociation("drafts")).toBeInstanceOf(HasManyReflection);
        expect(warn).toHaveBeenCalledExactlyOnceWith(
          expect.stringMatching(/^Passing versions association name/),
          expect.toSatisfy((lines: unknown[]) =>
            lines.some((line) => String(line).includes(`${import.meta.filename}:`)),
          ),
        );
      });

      it("name can be passed in the options hash", () => {
        const klass = class extends ApplicationRecord {
          static {
            this.hasPaperTrail({ versions: { name: "drafts" } });
          }
        };
        expect(klass.reflectOnAssociation("drafts")).toBeInstanceOf(HasManyReflection);
      });

      it("class_name can be passed in the options hash", () => {
        const klass = class extends ApplicationRecord {
          static {
            this.hasPaperTrail({ versions: { className: "NoObjectVersion" } });
          }
        };
        expect(klass.reflectOnAssociation("versions")!.options.className).toBe("NoObjectVersion");
      });

      it("allows any option that has_many supports", () => {
        const klass = class extends ApplicationRecord {
          static {
            this.hasPaperTrail({ versions: { autosave: true, validate: true } });
          }
        };
        expect(klass.reflectOnAssociation("versions")!.options.autosave).toBe(true);
        expect(klass.reflectOnAssociation("versions")!.options.validate).toBe(true);
      });

      it("can even override options that PaperTrail adds to has_many", () => {
        const klass = class extends ApplicationRecord {
          static {
            this.hasPaperTrail({ versions: { as: "foo" } });
          }
        };
        expect(klass.reflectOnAssociation("versions")!.options.as).toBe("foo");
      });

      it("raises an error on unknown has_many options", () => {
        expect(
          () =>
            class extends ApplicationRecord {
              static {
                this.hasPaperTrail({ versions: { readMyMind: true, validate: true } as never });
              }
            },
        ).toThrow(/Unknown key: :readMyMind. Valid keys are: .*:className,/);
      });

      describe("passing an abstract class to class_name", () => {
        it("raises an error", () => {
          expect(
            () =>
              class extends ApplicationRecord {
                static {
                  this.hasPaperTrail({ versions: { className: "AbstractVersion" } });
                }
              },
          ).toThrow(/use concrete \(not abstract\) version models/);
        });
      });
    });

    describe("class_name:", () => {
      it("can be used instead of versions: {class_name: ...}", () => {
        const warn = vi.spyOn(PaperTrail.deprecator(), "warn").mockReturnValue(null as never);
        const klass = class extends ApplicationRecord {
          static {
            this.hasPaperTrail({ className: "NoObjectVersion" });
          }
        };
        expect(klass.reflectOnAssociation("versions")!.options.className).toBe("NoObjectVersion");
        expect(warn).toHaveBeenCalledExactlyOnceWith(
          expect.stringMatching(/^Passing Version class name/),
          expect.toSatisfy((lines: unknown[]) =>
            lines.some((line) => String(line).includes(`${import.meta.filename}:`)),
          ),
        );
      });
    });
  });
});
