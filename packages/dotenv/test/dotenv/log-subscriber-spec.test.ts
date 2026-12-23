import { beforeEach, describe, expect, it } from "vitest";
import { Notifications } from "@blazetrails/activesupport";
import { Logger } from "@blazetrails/ruby-compat/logger";
import { env as ENV, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { fixturePath } from "../spec-helper.js";

import { Dotenv } from "../../lib/dotenv.js";
import "../../lib/trails.js";

describe("Dotenv::LogSubscriber", () => {
  let logs: StringIO;

  beforeEach(() => {
    logs = new StringIO();
    Dotenv.instrumenter = Notifications;
    Dotenv.Trails.logger = new Logger(logs);
  });

  describe("load", () => {
    it("logs when a file is loaded", () => {
      Dotenv.load(fixturePath("plain.env"));
      expect(logs.string()).toMatch(/Loaded.*plain.env/);
      expect(logs.string()).toMatch(/Set.*PLAIN/);
    });
  });

  describe("update", () => {
    it("logs when a new instance variable is set", () => {
      Dotenv.update({ PLAIN: "true" });
      expect(logs.string()).toMatch(/Set.*PLAIN/);
    });

    it("logs when an instance variable is overwritten", () => {
      setEnv("PLAIN", "nope");
      Dotenv.update({ PLAIN: "true" }, { overwrite: true });
      expect(logs.string()).toMatch(/Set.*PLAIN/);
    });

    it("does not log when an instance variable is not overwritten", () => {
      setEnv("FOO", "existing");
      Dotenv.update({ FOO: "new" });
      expect(logs.string()).not.toMatch(/FOO/);
    });

    it("does not log when an instance variable is unchanged", () => {
      setEnv("PLAIN", "true");
      Dotenv.update({ PLAIN: "true" }, { overwrite: true });
      expect(logs.string()).not.toMatch(/PLAIN/);
    });
  });

  describe("save", () => {
    it("logs when a snapshot is saved", () => {
      Dotenv.save();
      expect(logs.string()).toMatch(/Saved/);
    });
  });

  describe("restore", () => {
    it("logs restored keys", () => {
      const previousValue = ENV["PWD"]!;
      setEnv("PWD", "/tmp");
      Dotenv.restore();

      expect(logs.string()).toMatch(/Restored.*PWD/);

      expect(logs.string()).not.toContain(previousValue);
    });

    it("logs unset keys", () => {
      setEnv("DOTENV_TEST", "LogSubscriber");
      Dotenv.restore();
      expect(logs.string()).toMatch(/Unset.*DOTENV_TEST/);
    });

    it("does not log if no keys unset or restored", () => {
      Dotenv.restore();
      expect(logs.string()).not.toMatch(/Restored|Unset/);
    });
  });
});
