import { Logger, Notifications } from "@blazetrails/activesupport";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { DSL } from "../../../lib/dsl.js";
import { Flipper } from "../../../lib/flipper.js";
import { LogSubscriber } from "../../../lib/instrumentation/log-subscriber.js";
import "../../spec-helper.js";

LogSubscriber.detach();

describe("Flipper::Instrumentation::LogSubscriber", () => {
  let io: StringIO;
  let flipper: DSL;

  beforeEach(() => {
    const memory = new Flipper.Adapters.Memory();
    const adapter = new Flipper.Adapters.Instrumented(memory, { instrumenter: Notifications });
    flipper = Flipper.new(adapter, { instrumenter: Notifications });
    Flipper.register(
      "admins",
      (actor: { isAdmin?(): boolean }) => typeof actor.isAdmin === "function" && actor.isAdmin(),
    );

    io = new StringIO();
    const logger = new Logger(io);
    logger.formatter = {
      call: (_severity: unknown, _datetime: unknown, _progname: unknown, msg: unknown) =>
        `${msg as string}\n`,
    } as never;
    LogSubscriber.logger = logger;
  });

  afterEach(() => {
    LogSubscriber.logger = null;
  });

  beforeAll(() => {
    LogSubscriber.attach();
  });

  afterAll(() => {
    LogSubscriber.detach();
  });

  function findLine(str: string): string {
    const lines = io.string().split("\n");
    const line = lines.find((line) => line.includes(str));
    if (line === undefined) {
      throw new RuntimeError(
        `Could not find line matching ${rbInspect(str)} in ${rbInspect(lines)}`,
      );
    }
    return line;
  }

  function clearLogs(): void {
    io.truncate(0);
    io.rewind();
  }

  describe("feature enabled checks", () => {
    beforeEach(async () => {
      clearLogs();
      await flipper.get("search").isEnabled();
    });

    it("logs feature calls with result after operation", () => {
      const featureLine = findLine("Flipper feature(search) enabled? false");
      expect(featureLine).toContain("[ actors=nil ]");
    });

    it("logs adapter calls", () => {
      const adapterLine = findLine("Flipper feature(search) adapter(memory) get");
      expect(adapterLine).toContain("[ result={");
      expect(adapterLine).toContain("} ]");
    });
  });

  describe("feature enabled checks on a named instance", () => {
    beforeEach(async () => {
      Flipper.configure((config) => {
        config.named("cross_app", (named) => {
          named.instrumenter = Notifications;
        });
      });
      clearLogs();
      await Flipper.named("cross_app").get("search").isEnabled();
    });

    it("names the instance", () => {
      expect(findLine("Flipper[cross_app] feature(search) enabled? false")).toContain(
        "[ actors=nil ]",
      );
    });
  });

  describe("feature enabled checks with an actor", () => {
    const user = new Flipper.Types.Actor(new Flipper.Actor("1"));

    beforeEach(async () => {
      clearLogs();
      await flipper.get("search").isEnabled(user);
    });

    it("logs actors for feature", () => {
      const featureLine = findLine("Flipper feature(search) enabled?");
      expect(featureLine).toContain(rbInspect(user));
    });
  });

  describe("changing feature enabled state", () => {
    const user = new Flipper.Types.Actor(new Flipper.Actor("1"));

    beforeEach(async () => {
      clearLogs();
      await flipper.get("search").enable(user);
    });

    it("logs feature calls with result in brackets", () => {
      const featureLine = findLine("Flipper feature(search) enable true");
      expect(featureLine).toContain(`[ thing=${rbInspect(user)} gate_name=actor ]`);
    });

    it("logs adapter value", () => {
      const adapterLine = findLine("Flipper feature(search) adapter(memory) enable");
      expect(adapterLine).toContain("[ result=");
    });
  });

  describe("getting all the features from the adapter", () => {
    beforeEach(async () => {
      clearLogs();
      await flipper.features();
    });

    it("logs adapter calls", () => {
      const adapterLine = findLine("Flipper adapter(memory) features");
      expect(adapterLine).toContain("[ result=");
    });
  });
});
