import { afterEach, describe, expect, it } from "vitest";
import "./spec-helper.js";
import { PaperTrail } from "@blazetrails/paper-trail";
import { describeWithVersioning, withVersioning } from "@blazetrails/paper-trail/vitest";
import { Gem } from "@blazetrails/ruby-compat/gem";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Thread } from "@blazetrails/ruby-compat/thread";

describe("PaperTrail", () => {
  describe(".request", () => {
    it("returns the value returned by the block", () => {
      expect(PaperTrail.request({ whodunnit: "abe lincoln" }, () => "A test")).toBe("A test");
    });
  });

  describe("#config", { meta: { versioning: true } }, () => {
    it("allows for config values to be set", () => {
      expect(PaperTrail.config().enabled).toBe(true);
      PaperTrail.config().enabled = false;
      expect(PaperTrail.config().enabled).toBe(false);
    });

    it("accepts blocks and yield the config instance", () => {
      expect(PaperTrail.config().enabled).toBe(true);
      PaperTrail.config((c) => {
        c.enabled = false;
      });
      expect(PaperTrail.config().enabled).toBe(false);
    });
  });

  describe("#configure", () => {
    it("is an alias for the `config` method", () => {
      expect(PaperTrail.configure).toBe(PaperTrail.config);
    });
  });

  describe(".gem_version", () => {
    it("returns a Gem::Version", () => {
      const v = PaperTrail.gemVersion();
      expect(v).toBeInstanceOf(Gem.Version);
      expect(v.toString()).toBe(PaperTrail.VERSION.STRING);
    });
  });

  describe("when enabled", () => {
    afterEach(() => {
      PaperTrail.enabled = true;
    });

    it("affects all threads", async () => {
      await new Thread(() => {
        PaperTrail.enabled = false;
      }).join();
      expect(PaperTrail.isEnabled()).toBe(false);
    });
  });

  describe("when default", () => {
    it("has versioning off by default", () => {
      expect(PaperTrail.isEnabled()).toBeFalsy();
    });

    it("has versioning on in a `with_versioning` block", () => {
      expect(PaperTrail.isEnabled()).toBeFalsy();
      withVersioning(() => {
        expect(PaperTrail.isEnabled()).toBeTruthy();
      });
      expect(PaperTrail.isEnabled()).toBeFalsy();
    });

    describe("when error within `with_versioning` block", () => {
      it("reverts the value of `PaperTrail.enabled?` to its previous state", () => {
        expect(PaperTrail.isEnabled()).toBeFalsy();
        expect(() =>
          withVersioning(() => {
            throw new RuntimeError("unhandled exception");
          }),
        ).toThrow(RuntimeError);
        expect(PaperTrail.isEnabled()).toBeFalsy();
      });
    });
  });

  describe("with `versioning: true`", { meta: { versioning: true } }, () => {
    it("has versioning on by default", () => {
      expect(PaperTrail.isEnabled()).toBeTruthy();
    });

    it("keeps versioning on after a with_versioning block", () => {
      expect(PaperTrail.isEnabled()).toBeTruthy();
      withVersioning(() => {
        expect(PaperTrail.isEnabled()).toBeTruthy();
      });
      expect(PaperTrail.isEnabled()).toBeTruthy();
    });
  });

  describe("with `with_versioning` block at class level", () => {
    it("expect(described_class).not_to be_enabled", () => {
      expect(PaperTrail.isEnabled()).toBeFalsy();
    });

    describeWithVersioning(() => {
      it("has versioning on by default", () => {
        expect(PaperTrail.isEnabled()).toBeTruthy();
      });
    });

    it("does not leak the `enabled?` state into successive tests", () => {
      expect(PaperTrail.isEnabled()).toBeFalsy();
    });
  });

  describe(".version", () => {
    it("returns the expected String", () => {
      expect(PaperTrail.version()).toBe(PaperTrail.VERSION.STRING);
    });
  });
});
