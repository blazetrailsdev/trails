import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BacktraceCleaner, Logger, Notifications } from "@blazetrails/activesupport";
import { assertRaises } from "@blazetrails/activesupport/testing/assertions";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { excBacktrace, type Location } from "@blazetrails/ruby-compat/backtrace-location";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { setDeprecatedAssociationsOptions } from "../../../lib/active-record.js";
import { Deprecation } from "../../../lib/associations/deprecation.js";
import { DeprecatedAssociationError } from "../../../lib/associations/errors.js";
import { Base } from "../../../lib/base.js";
import { LogSubscriber } from "../../../lib/log-subscriber.js";
import { fixtures } from "../../support/use-fixtures.js";
import "../../models/dats.js";
import { DATSAuthor } from "../../models/dats/author.js";
import { DATSBulb } from "../../models/dats/bulb.js";
import { DATSCar } from "../../models/dats/car.js";
import { DATSCategory } from "../../models/dats/category.js";

interface DeprecationPayload {
  reflection: unknown;
  message: string;
  location: Location;
  backtrace: Location[];
}

const FILE = new URL(import.meta.url).pathname;
const THIS_FILE = "test/cases/associations/deprecation.test.ts";

describe("AssociationDeprecationTest", () => {
  fixtures([]);

  let originalMode: typeof Deprecation.mode;
  let originalBacktrace: boolean;
  let originalBacktraceCleaner: BacktraceCleaner;

  beforeEach(() => {
    originalMode = Deprecation.mode;
    originalBacktrace = Deprecation.backtrace;
    originalBacktraceCleaner = LogSubscriber.backtraceCleaner;

    const bc = new BacktraceCleaner();
    bc.addSilencer((line) => !line.includes(THIS_FILE));

    LogSubscriber.backtraceCleaner = bc;
  });

  afterEach(() => {
    Deprecation.mode = originalMode;
    Deprecation.backtrace = originalBacktrace;
    LogSubscriber.backtraceCleaner = originalBacktraceCleaner;
  });

  function currentLine(): number {
    return Number(/deprecation\.test\.ts:(\d+)/.exec(new Error().stack!.split("\n")[2])![1]);
  }

  function assertMessage(message: string, line: number) {
    expect(message).toMatch(
      new RegExp(
        `The association DATS::Car#deprecatedTires is deprecated, the method deprecatedTires was invoked \\(.*${THIS_FILE}:${line}:`,
      ),
    );
  }

  describe("OptionsTest", () => {
    it("valid options, mode only", () => {
      setDeprecatedAssociationsOptions({ mode: "warn" });
      expect(Deprecation.mode).toBe("warn");
      expect(Deprecation.backtrace).toBe(false);
    });

    it("valid options, backtrace only", () => {
      setDeprecatedAssociationsOptions({ backtrace: true });
      expect(Deprecation.mode).toBe("warn");
      expect(Deprecation.backtrace).toBe(true);
    });

    it("valid options, both", () => {
      setDeprecatedAssociationsOptions({ mode: "notify", backtrace: true });
      expect(Deprecation.mode).toBe("notify");
      expect(Deprecation.backtrace).toBe(true);
    });

    it("not a hash", async () => {
      const error = await assertRaises([ArgumentError], {}, () => {
        setDeprecatedAssociationsOptions("invalid" as never);
      });
      expect(error.message).toBe("deprecated_associations_options must be a hash");
    });

    it("invalid keys", async () => {
      const error = await assertRaises([ArgumentError], {}, () => {
        setDeprecatedAssociationsOptions({ invalid: true } as never);
      });
      expect(error.message).toBe(
        "invalid deprecated_associations_options key :invalid (valid keys are :mode and :backtrace)",
      );
    });

    it("invalid mode", async () => {
      const error = await assertRaises([ArgumentError], {}, () => {
        setDeprecatedAssociationsOptions({ mode: "invalid" as never });
      });
      expect(error.message).toBe(
        "invalid deprecated associations mode :invalid (valid modes are :warn, :raise, and :notify)",
      );
    });
  });

  describe("ModeWriterTest", () => {
    it("valid values", () => {
      for (const mode of ["warn", "raise", "notify"] as const) {
        Deprecation.mode = mode;
        expect(Deprecation.mode).toBe(mode);
      }
    });

    it("invalid values", async () => {
      const error = await assertRaises([ArgumentError], {}, () => {
        Deprecation.mode = "invalid" as never;
      });
      expect(error.message).toBe(
        "invalid deprecated associations mode :invalid (valid modes are :warn, :raise, and :notify)",
      );
    });

    it("the backtrace flag becomes a true/false singleton", () => {
      Deprecation.backtrace = 1;
      expect(Deprecation.backtrace).toBe(true);

      Deprecation.backtrace = null;
      expect(Deprecation.backtrace).toBe(false);
    });
  });

  describe("with a logger", () => {
    let originalLogger: typeof Base.logger;
    let io: StringIO;

    beforeEach(() => {
      Deprecation.mode = "warn";
      originalLogger = Base.logger;
      io = new StringIO();
      Base.logger = new Logger(io);
    });

    afterEach(() => {
      Base.logger = originalLogger;
    });

    describe("WarnModeTest", () => {
      it("report warns in :warn mode", () => {
        const line = currentLine() + 1;
        void new DATSCar().deprecatedTires;
        assertMessage(io.string(), line);
      });
    });

    describe("WarnBacktraceModeTest", () => {
      it("report warns in :warn mode", () => {
        Deprecation.backtrace = true;
        const line = currentLine() + 1;
        void new DATSCar().deprecatedTires;

        assertMessage(io.string(), line);
        expect(io.string()).toContain(`${THIS_FILE}:${line}:`);
      });
    });

    describe("WarnModeNoLoggerTest", () => {
      it("report does not assume the logger is present", () => {
        Base.logger = null as never;
        expect(() => new DATSCar().deprecatedTires).not.toThrow();
      });
    });
  });

  describe("RaiseModeTest", () => {
    it("report raises an error in :raise mode", async () => {
      Deprecation.mode = "raise";
      const line = currentLine() + 2;
      const error = await assertRaises([DeprecatedAssociationError], {}, () => {
        void new DATSCar().deprecatedTires;
      });
      assertMessage(error.message, line);
    });
  });

  describe("RaiseBacktraceModeTest", () => {
    it("report raises an error in :raise mode", async () => {
      Deprecation.mode = "raise";
      Deprecation.backtrace = true;
      const line = currentLine() + 2;
      const error = await assertRaises([DeprecatedAssociationError], {}, () => {
        void new DATSCar().deprecatedTires;
      });

      assertMessage(error.message, line);
      expect(excBacktrace(error)!.at(-2)).toContain(`${THIS_FILE}:${line}:`);
    });
  });

  describe("NotifyModeTest", () => {
    beforeEach(() => {
      Deprecation.mode = "notify";
      Deprecation.backtrace = true;
    });

    async function assertUserFacingReflection(model: typeof Base, association: string) {
      const payloads: Record<string, unknown>[] = [];
      await Notifications.subscribed(
        (event: { payload: Record<string, unknown> }) => payloads.push(event.payload),
        "deprecated_association.active_record",
        () => void (new model() as unknown as Record<string, unknown>)[association],
      );

      expect(payloads.length).toBe(1);
      expect(payloads[0].reflection).toBe(model.reflectOnAssociation(association));
    }

    it("report publishes an Active Support notification in :notify mode", async () => {
      const payloads: DeprecationPayload[] = [];
      let line!: number;
      await Notifications.subscribed(
        (event: { payload: DeprecationPayload }) => payloads.push(event.payload),
        "deprecated_association.active_record",
        () => {
          line = currentLine() + 1;
          void new DATSCar().deprecatedTires;
        },
      );

      expect(payloads.length).toBe(1);
      const payload = payloads[0];

      expect(payload.reflection).toBe(DATSCar.reflectOnAssociation("deprecatedTires"));

      assertMessage(payload.message, line);

      expect(payload.location.path).toBe(FILE);
      expect(payload.location.lineno).toBe(line);

      expect(payload.backtrace.at(-2)!.path).toBe(FILE);
      expect(payload.backtrace.at(-2)!.lineno).toBe(line);
    });

    it("has_many receives the user-facing reflection in the payload", async () => {
      await assertUserFacingReflection(DATSAuthor, "deprecatedPosts");
    });

    it("has_one receives the user-facing reflection in the payload", async () => {
      await assertUserFacingReflection(DATSAuthor, "deprecatedPost");
    });

    it("belongs_to receives the user-facing reflection in the payload", async () => {
      await assertUserFacingReflection(DATSBulb, "deprecatedCar");
    });

    it("has_many :through receives the user-facing reflection in the payload", async () => {
      await assertUserFacingReflection(DATSAuthor, "deprecatedHasManyThrough");
    });

    it("has_one :through receives the user-facing reflection in the payload", async () => {
      await assertUserFacingReflection(DATSAuthor, "deprecatedHasOneThrough");
    });

    it("HABTM receives the user-facing reflection in the payload", async () => {
      await assertUserFacingReflection(DATSCategory, "deprecatedPosts");
    });
  });
});
