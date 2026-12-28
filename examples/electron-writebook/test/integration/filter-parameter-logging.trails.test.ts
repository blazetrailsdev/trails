import { beforeEach, describe, expect, it } from "vitest";
import { ActionController } from "@blazetrails/actionpack";
import { Logger } from "@blazetrails/activesupport";
import { StringIO } from "@blazetrails/ruby-compat";
import { ApplicationIntegrationTest, resetDatabase } from "../test-helper.ts";

describe("FilterParameterLogging", () => {
  beforeEach(resetDatabase);

  it("filters a password and an email address from the logged parameters", async () => {
    const t = new ApplicationIntegrationTest("filtering");
    await t.firstRun();
    await t.delete("/session");

    const log = new StringIO();
    const { logger } = ActionController.Base;
    ActionController.Base.logger = new Logger(log) as never;
    try {
      await t.post("/session", {
        params: { email_address: "ada@example.com", password: "secret123456" },
      });
    } finally {
      ActionController.Base.logger = logger;
    }

    const parameters = log
      .string()
      .split("\n")
      .find((line) => line.includes("Parameters:"));
    expect(parameters).toMatch(/email_address.*\[FILTERED\].*password.*\[FILTERED\]/);
    expect(log.string()).not.toMatch(/ada@example\.com|secret123456/);
  });
});
