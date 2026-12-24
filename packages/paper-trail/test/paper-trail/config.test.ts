import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { Base, RecordInvalid } from "@blazetrails/activerecord";
import { Logger } from "@blazetrails/activesupport";
import { PaperTrail } from "@blazetrails/paper-trail";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import {
  Comment,
  LimitedBicycle,
  UnlimitedBicycle,
  Vehicle,
  Widget,
} from "../dummy-app/app/models.js";

const { Config } = PaperTrail;

describe("Config", () => {
  useTransactionalFixtures();

  describe(".instance", () => {
    it("returns the singleton instance", () => {
      expect(() => Config.instance()).not.toThrow();
    });
  });

  describe(".new", () => {
    it("raises NoMethodError", () => {
      expect(() => (Config as unknown as { new: () => unknown }).new()).toThrow(NoMethodError);
    });
  });

  describe(".version_error_behavior", { meta: { versioning: true } }, () => {
    let logger: Logger;
    let warn: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      logger = new Logger(null);
      logger.level = Logger.WARN;
      warn = vi.spyOn(logger, "warn").mockReturnValue(true);

      Base.logger = logger;
    });

    afterEach(() => {
      Base.logger = null;
      vi.restoreAllMocks();
    });

    describe("when :legacy", () => {
      describe("when version cannot be created", () => {
        beforeEach(() => {
          PaperTrail.config().versionErrorBehavior = "legacy";
        });

        it("raises an error but does not log on create", async () => {
          await expect(Comment.createBang({ content: "Henry" })).rejects.toThrow(RecordInvalid);
          expect(warn).not.toHaveBeenCalled();
        });

        it("logs but does not raise error on update", async () => {
          const comment = await PaperTrail.request({ whodunnit: "Foo" }, () =>
            Comment.createBang({ content: "Henry" }),
          );
          await expect(comment.updateBang({ content: "Brad" })).resolves.not.toThrow();
          expect(warn).toHaveBeenCalled();
        });

        it("does not raise error or log on update_columns", async () => {
          const comment = await PaperTrail.request({ whodunnit: "Foo" }, () =>
            Comment.createBang({ content: "Henry" }),
          );
          await expect(comment.updateColumns({ content: "Brad" })).resolves.not.toThrow();
          expect(warn).not.toHaveBeenCalled();
        });

        it("logs but does not raise error on destroy", async () => {
          const comment = await PaperTrail.request({ whodunnit: "Foo" }, () =>
            Comment.createBang({ content: "Henry" }),
          );
          await expect(comment.destroyBang()).resolves.not.toThrow();
          expect(warn).toHaveBeenCalled();
        });
      });
    });

    describe("when exception", () => {
      describe("when version cannot be created", () => {
        beforeEach(() => {
          PaperTrail.config().versionErrorBehavior = "exception";
        });

        afterEach(() => {
          PaperTrail.config().versionErrorBehavior = "legacy";
        });

        it("raises an error but does not log on create", async () => {
          await expect(Comment.createBang({ content: "Henry" })).rejects.toThrow(RecordInvalid);
          expect(warn).not.toHaveBeenCalled();
        });

        it("raises an error but does not on update", async () => {
          const comment = await PaperTrail.request({ whodunnit: "Foo" }, () =>
            Comment.createBang({ content: "Henry" }),
          );
          await expect(comment.updateBang({ content: "Brad" })).rejects.toThrow(RecordInvalid);
          expect(warn).not.toHaveBeenCalled();
        });

        it("does not raise an error or log on update_columns", async () => {
          const comment = await PaperTrail.request({ whodunnit: "Foo" }, () =>
            Comment.createBang({ content: "Henry" }),
          );
          await expect(comment.updateColumns({ content: "Brad" })).resolves.not.toThrow();
          expect(warn).not.toHaveBeenCalled();
        });

        it("raises an error but does not log on destroy", async () => {
          const comment = await PaperTrail.request({ whodunnit: "Foo" }, () =>
            Comment.createBang({ content: "Henry" }),
          );
          await expect(comment.destroyBang()).rejects.toThrow(RecordInvalid);
          expect(warn).not.toHaveBeenCalled();
        });
      });
    });

    describe("when log", () => {
      describe("when version cannot be created", () => {
        beforeEach(() => {
          PaperTrail.config().versionErrorBehavior = "log";
        });

        afterEach(() => {
          PaperTrail.config().versionErrorBehavior = "legacy";
        });

        it("logs and does not raise an error on create", async () => {
          await expect(Comment.createBang({ content: "Henry" })).resolves.not.toThrow();
          expect(warn).toHaveBeenCalled();
        });

        it("logs and does not raise an error on update", async () => {
          const comment = await PaperTrail.request({ whodunnit: "Foo" }, () =>
            Comment.createBang({ content: "Henry" }),
          );
          await expect(comment.updateBang({ content: "Brad" })).resolves.not.toThrow();
          expect(warn).toHaveBeenCalled();
        });

        it("does not raise an error or log on update_columns", async () => {
          const comment = await PaperTrail.request({ whodunnit: "Foo" }, () =>
            Comment.createBang({ content: "Henry" }),
          );
          await expect(comment.updateColumns({ content: "Brad" })).resolves.not.toThrow();
          expect(warn).not.toHaveBeenCalled();
        });

        it("logs and does not raise an error on destroy", async () => {
          const comment = await PaperTrail.request({ whodunnit: "Foo" }, () =>
            Comment.createBang({ content: "Henry" }),
          );
          await expect(comment.destroyBang()).resolves.not.toThrow();
          expect(warn).toHaveBeenCalled();
        });
      });
    });

    describe("when silent", () => {
      describe("when version cannot be created", () => {
        beforeEach(() => {
          PaperTrail.config().versionErrorBehavior = "silent";
        });

        afterEach(() => {
          PaperTrail.config().versionErrorBehavior = "legacy";
        });

        it("does not log or raise an error on create", async () => {
          await expect(Comment.createBang({ content: "Henry" })).resolves.not.toThrow();
          expect(warn).not.toHaveBeenCalled();
        });

        it("does not log or raise an error on update", async () => {
          const comment = await PaperTrail.request({ whodunnit: "Foo" }, () =>
            Comment.createBang({ content: "Henry" }),
          );
          await expect(comment.updateBang({ content: "Brad" })).resolves.not.toThrow();
          expect(warn).not.toHaveBeenCalled();
        });

        it("does not log or raise an error on update_columns", async () => {
          const comment = await PaperTrail.request({ whodunnit: "Foo" }, () =>
            Comment.createBang({ content: "Henry" }),
          );
          await expect(comment.updateColumns({ content: "Brad" })).resolves.not.toThrow();
          expect(warn).not.toHaveBeenCalled();
        });

        it("does not log or raise an error on destroy", async () => {
          const comment = await PaperTrail.request({ whodunnit: "Foo" }, () =>
            Comment.createBang({ content: "Henry" }),
          );
          await expect(comment.destroyBang()).resolves.not.toThrow();
          expect(warn).not.toHaveBeenCalled();
        });
      });
    });
  });

  describe(".version_limit", { meta: { versioning: true } }, () => {
    afterEach(() => {
      PaperTrail.config().versionLimit = null;
    });

    it("limits the number of versions to 3 (2 plus the created at event)", async () => {
      PaperTrail.config().versionLimit = 2;
      const widget = await Widget.createBang({ name: "Henry" });
      for (let i = 0; i < 6; i += 1) await widget.updateAttribute("name", SecureRandom.hex(8));
      expect((await widget.versions.first())!.event).toBe("create");
      expect(await widget.versions.size()).toBe(3);
    });

    it("overrides the general limits to 4 (3 plus the created at event)", async () => {
      PaperTrail.config().versionLimit = 100;
      const bike = await LimitedBicycle.createBang({ name: "Limited Bike" });
      for (let i = 0; i < 10; i += 1) await bike.updateAttribute("name", SecureRandom.hex(8));
      expect((await bike.versions.first())!.event).toBe("create");
      expect(await bike.versions.size()).toBe(4);
    });

    it("overrides the general limits with unlimited versions for model", async () => {
      PaperTrail.config().versionLimit = 3;
      const bike = await UnlimitedBicycle.createBang({ name: "Unlimited Bike" });
      for (let i = 0; i < 6; i += 1) await bike.updateAttribute("name", SecureRandom.hex(8));
      expect((await bike.versions.first())!.event).toBe("create");
      expect(await bike.versions.size()).toBe(7);
    });

    it("is not enabled on non-papertrail STI base classes, but enabled on subclasses", async () => {
      PaperTrail.config().versionLimit = 10;
      await Vehicle.createBang({ name: "A Vehicle", type: "Vehicle" });
      const limitedBike = await LimitedBicycle.createBang({ name: "Limited" });
      limitedBike.name = "A new name";
      await limitedBike.save();
      expect(await limitedBike.versions.length()).toBe(2);
    });
  });
});
