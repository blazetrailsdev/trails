import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { capture } from "@blazetrails/activesupport/testing/stream";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { TSREPL } from "@blazetrails/ruby-compat/repl-adapter";
import { Trails } from "../../lib/trails.js";
import { Console, ConsoleCommand } from "../../lib/commands/console.js";
import { TSREPLConsole } from "../../lib/commands/console/tsrepl-console.js";

class FakeConsole {
  static _started = false;
  static isStarted(): boolean {
    return this._started;
  }
  static start(): void {
    this._started = true;
  }
}

function buildApp(console: typeof FakeConsole | null) {
  return {
    sandbox: undefined as boolean | null | undefined,
    config: { console },
    name: () => "app",
    loadConsole() {},
  };
}

function parseArguments(args: string[]) {
  return new ConsoleCommand([], args).options;
}

describe("Trails::ConsoleTest", () => {
  const prevEnv = Trails.env;
  let app: ReturnType<typeof buildApp>;
  let output: string;
  const saved = { TRAILS_ENV: env.TRAILS_ENV, RACK_ENV: env.RACK_ENV };

  beforeEach(() => {
    FakeConsole._started = false;
    app = buildApp(FakeConsole);
    output = "";
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Trails.env = prevEnv;
    for (const [k, v] of Object.entries(saved)) {
      setEnv(k, v);
    }
  });

  async function start(argv: string[] = []) {
    const trailsConsole = await Console.new(app, parseArguments(argv));
    output = await capture(":stdout", () => trailsConsole.start());
  }

  async function withEnv(
    name: "TRAILS_ENV" | "RACK_ENV",
    value: string | undefined,
    block: () => Promise<void>,
  ) {
    setEnv("TRAILS_ENV", undefined);
    setEnv("RACK_ENV", undefined);
    if (value !== undefined) setEnv(name, value);
    await block();
  }

  it("sandbox option", async () => {
    expect((await Console.new(app, parseArguments(["--sandbox"]))).isSandbox()).toBeTruthy();
  });

  it("short version of sandbox option", async () => {
    expect((await Console.new(app, parseArguments(["-s"]))).isSandbox()).toBeTruthy();
  });

  it("no options", async () => {
    expect((await Console.new(app, parseArguments([]))).isSandbox()).toBeFalsy();
  });

  it("start", async () => {
    await start();
    expect(app.config.console!.isStarted()).toBeTruthy();
    expect(output).toMatch(/Loading \w+ environment \(Trails/);
  });

  it("start with sandbox", async () => {
    await start(["--sandbox"]);
    expect(app.config.console!.isStarted()).toBeTruthy();
    expect(app.sandbox).toBeTruthy();
    expect(output).toMatch(/Loading \w+ environment in sandbox \(Trails/);
  });

  it("console with environment", async () => {
    await start(["-e", "production"]);
    expect(output).toMatch(/\sproduction\s/);
  });

  it("console defaults to TSREPL", async () => {
    expect(((await Console.new(buildApp(null))).console as TSREPLConsole).name()).toBe("TSREPL");
  });

  it("prompt env colorization", async () => {
    const tsreplConsole = (await Console.new(buildApp(null))).console as TSREPLConsole;
    vi.spyOn(TSREPL.Color, "isColorable").mockReturnValue(true);
    const red = "\u001b[31m";
    const blue = "\u001b[34m";
    const magenta = "\u001b[35m";
    const clear = "\u001b[0m";

    Trails.env = "development";
    expect(tsreplConsole.colorizedEnv()).toBe(`${blue}dev${clear}`);

    Trails.env = "test";
    expect(tsreplConsole.colorizedEnv()).toBe(`${blue}test${clear}`);

    Trails.env = "production";
    expect(tsreplConsole.colorizedEnv()).toBe(`${red}prod${clear}`);

    Trails.env = "custom_env";
    expect(tsreplConsole.colorizedEnv()).toBe(`${magenta}custom_env${clear}`);
  });

  it("default environment with no trails env", async () => {
    await withEnv("TRAILS_ENV", undefined, async () => {
      await start();
      expect(output).toMatch(/\sdevelopment\s/);
    });
  });

  it("default environment with trails env", async () => {
    await withEnv("TRAILS_ENV", "special-production", async () => {
      await start();
      expect(output).toMatch(/\sspecial-production\s/);
    });
  });

  it("default environment with rack env", async () => {
    await withEnv("RACK_ENV", "production", async () => {
      await start();
      expect(output).toMatch(/\sproduction\s/);
    });
  });

  it("e option", async () => {
    await start(["-e", "special-production"]);
    expect(output).toMatch(/\sspecial-production\s/);
  });

  it("e option is properly expanded", async () => {
    await start(["-e", "prod"]);
    expect(output).toMatch(/\sproduction\s/);
  });

  it("environment option", async () => {
    await start(["--environment=special-production"]);
    expect(output).toMatch(/\sspecial-production\s/);
  });

  it("trails env is dev when environment option is dev and dev env is present", () => {
    vi.spyOn(
      ConsoleCommand.prototype as unknown as { availableEnvironments(): string[] },
      "availableEnvironments",
    ).mockReturnValue(["dev"]);
    expect(parseArguments(["-e", "dev"]).environment).toMatch("dev");
  });
});
