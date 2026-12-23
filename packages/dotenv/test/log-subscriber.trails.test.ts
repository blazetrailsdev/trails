import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { Logger } from "@blazetrails/ruby-compat/logger";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { Trails } from "@blazetrails/trailties";
import { fixturePath } from "./spec-helper.js";

import { Dotenv } from "../lib/dotenv.js";

describe("Dotenv::LogSubscriber outside its spec", () => {
  let logs: StringIO;

  const messages = () =>
    logs
      .string()
      .trimEnd()
      .split("\n")
      .map((line) => line.replace(/^.*? -- : /, ""));

  beforeEach(() => {
    Dotenv.Trails.logger = new Logger(null);
    logs = new StringIO();
    Dotenv.Trails.logger = new Logger(logs);
  });

  it("colors the file relative to the root, and each key set", () => {
    const root = vi.spyOn(Trails, "root").mockReturnValue(new Pathname(fixturePath("dotenv")));
    onTestFinished(() => root.mockRestore());
    Dotenv.load(fixturePath(".env"));
    expect(messages()).toEqual(["Set \x1b[36mDOTENV\x1b[0m", "Loaded \x1b[33m../.env\x1b[0m"]);
  });

  it("logs a restore as a snapshot, the keys unset and the keys restored", () => {
    setEnv("CHANGED", "1");
    setEnv("REMOVED", "1");
    Dotenv.save();
    setEnv("CHANGED", "2");
    setEnv("REMOVED", undefined);
    setEnv("ADDED", "1");
    Dotenv.restore();
    onTestFinished(() => {
      setEnv("CHANGED", undefined);
      setEnv("REMOVED", undefined);
      Dotenv.save();
    });
    expect(messages()).toEqual([
      "Saved a snapshot of \x1b[32mENV\x1b[0m",
      "Restored snapshot of \x1b[32mENV\x1b[0m",
      "Unset \x1b[31mADDED\x1b[0m",
      "Restored \x1b[36mCHANGED\x1b[0m, \x1b[36mREMOVED\x1b[0m",
    ]);
  });
});
