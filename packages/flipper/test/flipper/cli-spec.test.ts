import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
  env,
  getProcessAdapter,
  registerProcessAdapter,
  setEnv,
  SystemExit,
  type ProcessAdapter,
} from "@blazetrails/ruby-compat/process-adapter";
import { Shellwords } from "@blazetrails/ruby-compat/shellwords";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CLI } from "../../lib/cli.js";
import { Flipper } from "../../lib/flipper.js";
import "../spec-helper.js";

type Result = { status: number; stdout: string; stderr: string };

const fixtures = fileURLToPath(new URL("../fixtures/", import.meta.url));

describe("Flipper::CLI", () => {
  let stdout: StringIO;
  let stderr: StringIO;
  let cli: CLI;
  let adapter: ProcessAdapter;
  let flipperRequire: string | undefined;

  beforeEach(() => {
    adapter = getProcessAdapter()!;
    registerProcessAdapter(
      Object.create(adapter, {
        exit: {
          value: (code?: number) => {
            throw new SystemExit(code ?? 0);
          },
        },
      }),
    );
    flipperRequire = env["FLIPPER_REQUIRE"];
    setEnv("FLIPPER_REQUIRE", `${fixtures}environment`);

    stdout = Object.assign(new StringIO(), { isTTY: true });
    stderr = Object.assign(new StringIO(), { isTTY: true });
    cli = newCli();
  });

  afterEach(() => {
    setEnv("FLIPPER_REQUIRE", flipperRequire ?? null);
    setEnv("FLIPPER_CLOUD_LOGGING_ENABLED", null);
    registerProcessAdapter(adapter);
  });

  const newCli = () => new CLI({ stdout: stdout as never, stderr: stderr as never });

  const argv = () =>
    expect.getState().currentTestName!.split(" > ").slice(1, -1).flatMap(Shellwords.shellwords);

  const subject = () => runCli(argv());

  async function runCli(argv: string[]): Promise<Result> {
    let status = 0;

    try {
      await cli.run(argv);
    } catch (e) {
      if (!(e instanceof SystemExit)) throw e;
      status = e.status;
    }

    return { status, stdout: stdout.string(), stderr: stderr.string() };
  }

  describe("enable", () => {
    describe("feature", () => {
      it("enables the feature", async () => {
        const result = await subject();
        expect(result.status).toBe(0);
        // eslint-disable-next-line no-control-regex
        expect(result.stdout).toMatch(/feature.*\x1b\[32m.*enabled/);
        expect(await Flipper.isEnabled("feature")).toBe(true);
      });
    });

    describe("-a User;1 feature", () => {
      it("enables the feature for the actor", async () => {
        const result = await subject();
        expect(result.status).toBe(0);
        // eslint-disable-next-line no-control-regex
        expect(result.stdout).toMatch(/feature.*\x1b\[33m.*enabled.*User;1/s);
        expect(await Flipper.isEnabled("feature", new Flipper.Actor("User;1"))).toBe(true);
      });
    });

    describe("feature -g admins", () => {
      it("enables the feature for the group", async () => {
        const result = await subject();
        expect(result.status).toBe(0);
        expect(result.stdout).toMatch(/feature.*enabled.*admins/s);
        expect(
          [...(await Flipper.feature("feature").enabledGroups())].map((group) => group.name),
        ).toEqual(["admins"]);
      });
    });

    describe("feature -p 30", () => {
      it("enables the feature for the percentage of actors", async () => {
        const result = await subject();
        expect(result.status).toBe(0);
        expect(result.stdout).toMatch(/feature.*enabled.*30% of actors/s);
        expect(await Flipper.feature("feature").percentageOfActorsValue()).toEqual(30);
      });
    });

    describe("feature -t 50", () => {
      it("enables the feature for the percentage of time", async () => {
        const result = await subject();
        expect(result.status).toBe(0);
        expect(result.stdout).toMatch(/feature.*enabled.*50% of time/s);
        expect(await Flipper.feature("feature").percentageOfTimeValue()).toEqual(50);
      });
    });

    describe(`feature -x '{"Equal":[{"Property":"flipper_id"},"User;1"]}'`, () => {
      it("enables the feature for the expression", async () => {
        const result = await subject();
        expect(result.status).toBe(0);
        expect(result.stdout).toMatch(/feature.*enabled.*User;1/s);
        expect((await Flipper.feature("feature").expression())!.value).toEqual({
          Equal: [{ Property: ["flipper_id"] }, "User;1"],
        });
      });
    });

    describe("feature -p nope", () => {
      it("is expected to have_attributes(status: 1, stderr: /invalid argument: -p nope/)", async () => {
        expect(await subject()).toMatchObject({
          status: 1,
          stderr: expect.stringMatching(/invalid argument: -p nope/),
        });
      });
    });

    describe("feature -p", () => {
      it("is expected to have_attributes(status: 1, stderr: /missing argument: -p/)", async () => {
        expect(await subject()).toMatchObject({
          status: 1,
          stderr: expect.stringMatching(/missing argument: -p/),
        });
      });
    });

    describe("feature -p 150", () => {
      it("rejects a percentage over 100", async () => {
        expect(await subject()).toMatchObject({
          status: 1,
          stderr: expect.stringMatching(/invalid argument.*less than or equal to 100/),
        });
        expect((await Flipper.features()).size).toBe(0);
      });
    });

    describe("feature -t -1", () => {
      it("is expected to have_attributes(status: 1, stderr: /invalid argument.*positive number/)", async () => {
        expect(await subject()).toMatchObject({
          status: 1,
          stderr: expect.stringMatching(/invalid argument.*positive number/),
        });
      });
    });

    for (const option of ["-p 1/0", "-t 1/0"]) {
      describe(`feature -a User;1 ${option}`, () => {
        it("rejects a zero denominator and enables nothing", async () => {
          expect(await subject()).toEqual({
            status: 1,
            stdout: "",
            stderr: "invalid argument: percentage denominator must not be zero\n",
          });
          expect((await Flipper.features()).size).toBe(0);
        });
      });
    }

    describe(`feature -x '{"Nope":[]}'`, () => {
      it("is expected to have_attributes(status: 1, stderr: /Invalid expression.*Nope/m)", async () => {
        expect(await subject()).toMatchObject({
          status: 1,
          stderr: expect.stringMatching(/Invalid expression.*Nope/s),
        });
      });
    });

    describe("feature -x invalid_json", () => {
      it("expect(subject).to have_attributes(status: 1, stderr: /JSON parse error/m)", async () => {
        expect(await subject()).toMatchObject({
          status: 1,
          stderr: expect.stringMatching(/JSON parse error/),
        });
      });
    });

    describe("feature -x '{}'", () => {
      it("expect(subject).to have_attributes(status: 1, stderr: /Invalid expression/m)", async () => {
        expect(await subject()).toMatchObject({
          status: 1,
          stderr: expect.stringMatching(/Invalid expression/),
        });
      });
    });

    describe(`feature -a User;1 -x '{"All":[]}'`, () => {
      it("rejects an empty group and enables nothing", async () => {
        expect(await subject()).toMatchObject({
          status: 1,
          stderr: expect.stringMatching(/^Invalid expression: .*empty Any\/All groups/),
        });
        expect((await Flipper.features()).size).toBe(0);
      });
    });

    describe("feature -x 5", () => {
      it("is expected to have_attributes(status: 1, stderr: /\\AInvalid expression: 5 is not an expression/)", async () => {
        expect(await subject()).toMatchObject({
          status: 1,
          stderr: expect.stringMatching(/^Invalid expression: 5 is not an expression/),
        });
      });
    });
  });

  describe("disable", () => {
    describe("feature", () => {
      beforeEach(async () => {
        await Flipper.enable("feature");
      });

      it("disables the feature", async () => {
        expect(await subject()).toMatchObject({
          status: 0,
          stdout: expect.stringMatching(/feature.*disabled/),
        });
        expect(await Flipper.isEnabled("feature")).toBe(false);
      });
    });

    describe("feature -g admins", () => {
      beforeEach(async () => {
        await Flipper.enableGroup("feature", "admins");
      });

      it("disables the group", async () => {
        expect(await subject()).toMatchObject({
          status: 0,
          stdout: expect.stringMatching(/feature.*disabled/),
        });
        expect((await Flipper.feature("feature").enabledGroups()).size).toBe(0);
      });
    });

    describe(`feature -x '{"All":[]}'`, () => {
      beforeEach(async () => {
        await Flipper.enableExpression("feature", Flipper.property("plan").eq("basic"));
      });

      it("disables the expression", async () => {
        expect(await subject()).toMatchObject({
          status: 0,
          stdout: expect.stringMatching(/feature.*disabled/),
        });
        expect(await Flipper.feature("feature").expression()).toBeNull();
      });
    });

    describe("feature -x 5", () => {
      it("is expected to have_attributes(status: 1, stderr: /\\AInvalid expression: 5 is not an expression/)", async () => {
        expect(await subject()).toMatchObject({
          status: 1,
          stderr: expect.stringMatching(/^Invalid expression: 5 is not an expression/),
        });
      });
    });
  });

  describe("list", () => {
    beforeEach(async () => {
      await Flipper.enable("foo");
      await Flipper.disable("bar");
    });

    it("lists features", async () => {
      const result = await subject();
      expect(result).toMatchObject({ status: 0, stdout: expect.stringMatching(/foo.*enabled/) });
      expect(result).toMatchObject({ status: 0, stdout: expect.stringMatching(/bar.*disabled/) });
    });
  });

  for (const arg of ["-h", "--help", "help"]) {
    describe(arg, () => {
      it("is expected to have_attributes(status: 0, stdout: /Usage: flipper/)", async () => {
        expect(await subject()).toMatchObject({
          status: 0,
          stdout: expect.stringMatching(/Usage: flipper/),
        });
      });

      it("should list subcommands", async () => {
        const { stdout } = await subject();
        for (const subcommand of ["enable", "disable", "list"]) {
          expect(stdout).toMatch(new RegExp(subcommand));
        }
      });
    });
  }

  describe("help enable", () => {
    it("is expected to have_attributes(status: 0, stdout: /Usage: flipper enable \\[options\\] <feature>/)", async () => {
      expect(await subject()).toMatchObject({
        status: 0,
        stdout: expect.stringMatching(/Usage: flipper enable \[options\] <feature>/),
      });
    });

    it("is expected to have_attributes(stdout: /--expression=JSON/)", async () => {
      expect(await subject()).toMatchObject({
        stdout: expect.stringMatching(/--expression=JSON/),
      });
    });
  });

  describe("nope", () => {
    it("is expected to have_attributes(status: 1, stderr: /Unknown command: nope/)", async () => {
      expect(await subject()).toMatchObject({
        status: 1,
        stderr: expect.stringMatching(/Unknown command: nope/),
      });
    });
  });

  describe("help nope", () => {
    it("is expected to have_attributes(status: 1, stdout: /Usage: flipper/, stderr: /Unknown command: nope/)", async () => {
      expect(await subject()).toMatchObject({
        status: 1,
        stdout: expect.stringMatching(/Usage: flipper/),
        stderr: expect.stringMatching(/Unknown command: nope/),
      });
    });
  });

  for (const command of ["enable", "disable", "show"]) {
    describe(command, () => {
      it("is expected to have_attributes(status: 1, stdout: /Usage: flipper #{command} \\[options\\] <feature>/, stderr: /Missing feature name/)", async () => {
        expect(await subject()).toMatchObject({
          status: 1,
          stdout: expect.stringMatching(
            new RegExp(`Usage: flipper ${command} \\[options\\] <feature>`),
          ),
          stderr: expect.stringMatching(/Missing feature name/),
        });
      });
    });
  }

  describe("--nope", () => {
    it("is expected to have_attributes(status: 1, stderr: /invalid option: --nope/)", async () => {
      expect(await subject()).toMatchObject({
        status: 1,
        stderr: expect.stringMatching(/invalid option: --nope/),
      });
    });
  });

  describe("export", () => {
    beforeEach(async () => {
      await Flipper.enable("search");
      await Flipper.disable("analytics");
    });

    it("outputs valid JSON export", async () => {
      const result = await subject();
      expect(result).toMatchObject({ status: 0 });
      const data = JSON.parse(result.stdout);
      expect(data["version"]).toEqual(1);
      expect(data["features"]).toHaveProperty("search");
      expect(data["features"]).toHaveProperty("analytics");
    });
  });

  describe("outside an app", () => {
    beforeEach(() => {
      setEnv("FLIPPER_REQUIRE", `${fixtures}missing_environment`);
      cli = newCli();
    });

    const enableHelp = /Usage: flipper enable \[options\] <feature>\n.*--expression=JSON/s;

    for (const [command, usage] of Object.entries({
      "enable --help": enableHelp,
      "enable -h": enableHelp,
      "enable search --help": enableHelp,
      "show -h": /Usage: flipper show \[options\] <feature>/,
      "list --help": /Usage: flipper list/,
    })) {
      it(`prints help for ${command}`, async () => {
        expect(await runCli(Shellwords.shellwords(command))).toEqual({
          status: 0,
          stdout: expect.stringMatching(usage),
          stderr: "",
        });
      });
    }

    for (const argv of [
      ["enable", "--", "--help"],
      ["enable", "-a", "--help", "feature"],
      ["enable", "--actor", "-h", "feature"],
      ["disable", "-g", "--help", "feature"],
    ]) {
      it(`treats --help as an argument in ${argv.join(" ")}`, async () => {
        expect(await runCli(argv)).toMatchObject({
          status: 1,
          stderr: expect.stringMatching(/cannot load such file/),
        });
      });
    }

    it("still prints help after an option with an attached value", async () => {
      expect(await runCli(["enable", "--actor=User;1", "--help"])).toMatchObject({
        status: 0,
        stdout: expect.stringMatching(enableHelp),
      });
    });
  });

  describe("show foo", () => {
    describe("boolean", () => {
      beforeEach(async () => {
        await Flipper.enable("foo");
      });

      it("is expected to have_attributes(status: 0, stdout: /foo.*enabled/)", async () => {
        expect(await subject()).toMatchObject({
          status: 0,
          stdout: expect.stringMatching(/foo.*enabled/),
        });
      });
    });

    describe("actors", () => {
      beforeEach(async () => {
        await Flipper.enableActor("foo", new Flipper.Actor("User;1"));
      });

      it("is expected to have_attributes(status: 0, stdout: /User;1/)", async () => {
        expect(await subject()).toMatchObject({
          status: 0,
          stdout: expect.stringMatching(/User;1/),
        });
      });
    });

    describe("groups", () => {
      beforeEach(async () => {
        await Flipper.enableGroup("foo", "admins");
      });

      it("is expected to have_attributes(status: 0, stdout: /enabled.*admins/m)", async () => {
        expect(await subject()).toMatchObject({
          status: 0,
          stdout: expect.stringMatching(/enabled.*admins/s),
        });
      });
    });
  });

  describe("--version", () => {
    it('is expected to have_attributes(status: 0, stdout: "flipper #{Flipper::VERSION}\\n", stderr: "")', async () => {
      expect(await subject()).toEqual({
        status: 0,
        stdout: `flipper ${Flipper.VERSION}\n`,
        stderr: "",
      });
    });
  });

  describe("-v", () => {
    it('is expected to have_attributes(status: 0, stdout: "flipper #{Flipper::VERSION}\\n", stderr: "")', async () => {
      expect(await subject()).toEqual({
        status: 0,
        stdout: `flipper ${Flipper.VERSION}\n`,
        stderr: "",
      });
    });
  });

  it("runs without Bundler loaded, as after gem install flipper", async () => {
    const bin = fileURLToPath(new URL("../../bin/flipper.js", import.meta.url));
    const { stdout, stderr } = await promisify(execFile)(process.execPath, [bin, "--help"]);

    expect(stdout).toMatch(/Usage: flipper \[options\] <command>/);
    expect(stderr).toBe("");
  });
});
