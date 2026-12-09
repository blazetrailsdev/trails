import { beforeEach, describe, expect, it } from "vitest";
import { Logger, TaggedLogging } from "@blazetrails/activesupport";
import { StringIO } from "@blazetrails/ruby-compat";
import "../../test-helper.ts";
import { LogScrubbingFormatter } from "../../../lib/trails-ext/log-scrubbing-formatter.ts";

describe("LogScrubbingFormatterTest", () => {
  let formatter: LogScrubbingFormatter;

  beforeEach(() => {
    formatter = new LogScrubbingFormatter();
  });

  const format = (message: string): string => formatter.call("INFO", new Date(), "app", message);

  it("redacts the bot key path segment from a request log line", () => {
    const line = format(`Started POST "/rooms/1/5-Ab3xK9mQz1Rt/messages" for 203.0.113.10`);
    expect(line).toContain("/rooms/1/[FILTERED]/messages");
    expect(line).not.toContain("Ab3xK9mQz1Rt");
  });

  it("redacts the bot key reflected in a pagination Link header", () => {
    const line = format(
      `Link: <https://campfire.example.com/rooms/42/7-Zt9QmK1xz3Ab/messages?before=99>; rel="next"`,
    );
    expect(line).toContain("/rooms/42/[FILTERED]/messages?before=99");
    expect(line).not.toContain("Zt9QmK1xz3Ab");
  });

  it("redacts every occurrence on a line", () => {
    const line = format(
      "/rooms/1/5-Ab3xK9mQz1Rt/messages and /rooms/2/6-Cd4yL0nR2St7/messages/9/boosts",
    );
    expect(line).not.toContain("Ab3xK9mQz1Rt");
    expect(line).not.toContain("Cd4yL0nR2St7");
    expect(line.split("[FILTERED]").length - 1).toBe(2);
  });

  it("leaves non-bot room paths untouched", () => {
    const line = format(`Started GET "/rooms/1/messages" for 203.0.113.10`);
    expect(line).toContain("/rooms/1/messages");
    expect(line).not.toContain("[FILTERED]");
  });

  it("preserves surrounding log content", () => {
    expect(format("hello")).toContain("hello");
  });

  it("scrubs through the TaggedLogging + STDOUT logger stack as production wires it", async () => {
    const io = new StringIO();
    const base = new Logger(io);
    base.formatter = new LogScrubbingFormatter();
    const logger = TaggedLogging.new(base) as unknown as {
      tagged(tag: string, block: () => unknown): Promise<unknown> | unknown;
      info(message: string): unknown;
    };

    await logger.tagged("req-123", () =>
      logger.info(`Started POST "/rooms/1/5-Ab3xK9mQz1Rt/messages"`),
    );

    const output = io.string();
    expect(output).toContain("[req-123]");
    expect(output).toContain("/rooms/1/[FILTERED]/messages");
    expect(output).not.toContain("Ab3xK9mQz1Rt");
  });
});
