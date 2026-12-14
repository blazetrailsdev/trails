import { beforeEach, describe, expect, it } from "vitest";
import { ContinuousIntegration } from "../lib/continuous-integration.js";
import { assertNot } from "../lib/testing/assertions.js";
import { capture } from "../lib/testing/stream.js";

describe("ContinuousIntegrationTest", () => {
  let CI: ContinuousIntegration;

  beforeEach(() => {
    CI = new ContinuousIntegration();
  });

  it("successful step", async () => {
    const output = await capture("stdout", () => CI.step("Success!", "true"));
    expect(output).toMatch(/Success! passed/);
    expect(CI.isSuccess()).toBeTruthy();
  });

  it("failed step", async () => {
    const output = await capture("stdout", () => CI.step("Failed!", "false"));
    expect(output).toMatch(/Failed! failed/);
    assertNot(CI.isSuccess());
  });

  it("report with only successful steps combined gives success", async () => {
    const output = await capture("stdout", () =>
      CI.report("CI", async function () {
        await this.step("Success!", "true");
        await this.step("Success again!", "true");
      }),
    );

    expect(output).toMatch(/CI passed/);
    expect(CI.isSuccess()).toBeTruthy();
  });

  it("report with successful and failed steps combined gives failure", async () => {
    const output = await capture("stdout", () =>
      CI.report("CI", async function () {
        await this.step("Success!", "true");
        await this.step("Failed!", "false");
      }),
    );

    expect(output).toMatch(/CI failed/);
    assertNot(CI.isSuccess());
  });

  it("echo uses terminal coloring", async () => {
    const output = await capture("stdout", () => CI.echo("Hello", { type: "success" }));
    expect(output).toEqual("\x1b[1;32mHello\x1b[0m\n");
  });

  it("heading", async () => {
    const output = await capture("stdout", () => CI.heading("Hello", "To all of you"));
    expect(output).toMatch(/Hello[\s\S]*To all of you/);
  });

  it("failure output", async () => {
    const output = await capture("stdout", () =>
      CI.failure("This sucks", "But such is the life of programming sometimes"),
    );
    expect(output).toEqual(
      "\x1b[1;31m\n\nThis sucks\x1b[0m\n\x1b[1;90mBut such is the life of programming sometimes\n\x1b[0m\n",
    );
  });
});
