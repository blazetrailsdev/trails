import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  childProcessAdapterConfig,
  getChildProcess,
  registerChildProcessAdapter,
} from "@blazetrails/ruby-compat/child-process-adapter";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { stdout } from "@blazetrails/ruby-compat/process-adapter";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { assertNoMatch, assertNothingRaised } from "@blazetrails/activesupport/testing/assertions";
import { capture } from "@blazetrails/activesupport/testing/stream";
import { Configuration } from "../../lib/application/configuration.js";
import type { Generators } from "../../lib/configuration.js";
import { Generators as TrailsGenerators } from "../../lib/generators.js";
import { Base as ThorBase } from "@blazetrails/thor/shell";
import { Basic } from "@blazetrails/thor/shell/basic";
import { Color } from "@blazetrails/thor/shell/color";
import { DescendantsTracker } from "@blazetrails/activesupport";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { assertMatch } from "@blazetrails/activesupport/testing/assertions";
import { quietly } from "@blazetrails/activesupport/testing/stream";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { ARGV } from "@blazetrails/ruby-compat/process-adapter";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { invoke as commandInvoke } from "../../lib/command.js";
import { Base as GeneratorsBase } from "../../lib/generators/base.js";
import { Trails } from "../../lib/trails.js";
import type { Generation } from "../support/isolation/abstract-unit.js";
import "../support/isolation/abstract-unit.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type
interface GeneratorsTestCase extends Generation {}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
class GeneratorsTestCase extends TestCase {}
include(GeneratorsTestCase, Isolation);
registerSpecType(/^GeneratorsTest$/, GeneratorsTestCase);

type ConfiguredGenerators = Generators & Record<string, unknown>;

function withBareConfig(block: (c: Configuration) => void): void {
  block(new Configuration(new Pathname("/app")));
}

function toHash(hash: Map<unknown, unknown>): Record<string, unknown> {
  return Object.fromEntries(hash);
}

describe("GeneratorsTest", () => {
  let t: GeneratorsTestCase;

  beforeEach(async () => {
    t = new GeneratorsTestCase("test");
    await t.buildApp();
  });

  afterEach(() => t.teardownApp());

  it(
    "allow running plugin new generator inside Rails app directory",
    { timeout: 120_000 },
    async () => {
      await t.trails("plugin", "new", "vendor/plugins/bukkits");
      expect(
        File.isExist(
          File.join(await t.appPath(), "vendor/plugins/bukkits/test/dummy/config/application.ts"),
        ),
      ).toBeTruthy();
    },
  );

  it("allow generating plugin inside Rails app directory", { timeout: 120_000 }, async () => {
    await t.trails("generate", "plugin", "vendor/plugins/bukkits");
    expect(
      File.isExist(
        File.join(await t.appPath(), "vendor/plugins/bukkits/test/dummy/config/application.ts"),
      ),
    ).toBeTruthy();
  });

  it("generators default values", () => {
    withBareConfig((c) => {
      expect(c.generators().colorizeLogging).toBe(true);
      expect(toHash(c.generators().aliases)).toEqual({});
      expect(toHash(c.generators().options)).toEqual({});
      expect(c.generators().fallbacks).toEqual({});
    });
  });

  it("generators set trails options", () => {
    withBareConfig((c) => {
      const g = c.generators() as ConfiguredGenerators;
      g.orm = "data_mapper";
      g.testFramework = "rspec";
      g.helper = false;
      const expected = { trails: { orm: "data_mapper", testFramework: "rspec", helper: false } };
      expect(toHash(c.generators().options)).toEqual(expected);
    });
  });

  it("generators set trails aliases", () => {
    withBareConfig((c) => {
      c.generators().aliases = new Map([["trails", { testFramework: "-w" }]]) as never;
      const expected = { trails: { testFramework: "-w" } };
      expect(toHash(c.generators().aliases)).toEqual(expected);
    });
  });

  it("generators with hashes for options and aliases", () => {
    withBareConfig((c) => {
      c.generators((g) => {
        const configured = g as unknown as Record<string, (...args: unknown[]) => void>;
        configured.orm("data_mapper", { migration: false });
        configured.plugin({ aliases: { generator: "-g" }, generator: true });
      });

      const expected = {
        trails: { orm: "data_mapper" },
        plugin: { generator: true },
        data_mapper: { migration: false },
      };

      expect(toHash(c.generators().options)).toEqual(expected);
      expect(toHash(c.generators().aliases)).toEqual({ plugin: { generator: "-g" } });
    });
  });

  it("generators no color on initialization", () => {
    const shell = ThorBase.shell;
    ThorBase.shell = Color;
    try {
      withBareConfig((c) => {
        c.generators().colorizeLogging = false;
        TrailsGenerators.configureBang(c.generators());
      });

      expect(ThorBase.shell).toBe(Basic);
    } finally {
      ThorBase.shell = shell;
    }
  });

  it("api only generators hide assets, helper, js and css namespaces and set api option", () => {
    const hidden = [...TrailsGenerators.hiddenNamespaces()];
    const options = { ...TrailsGenerators.options().trails };
    try {
      withBareConfig((c) => {
        c.apiOnly = true;
        TrailsGenerators.configureBang(c.generators());
      });

      expect(TrailsGenerators.hiddenNamespaces()).toContain("assets");
      expect(TrailsGenerators.hiddenNamespaces()).toContain("helper");
      expect(TrailsGenerators.hiddenNamespaces()).toContain("js");
      expect(TrailsGenerators.hiddenNamespaces()).toContain("css");
      expect(TrailsGenerators.options().trails.api).toBeTruthy();
      expect(TrailsGenerators.options().trails.assets).toBe(false);
      expect(TrailsGenerators.options().trails.helper).toBe(false);
      expect(TrailsGenerators.options().trails.templateEngine).toBeNull();
    } finally {
      TrailsGenerators.hiddenNamespaces().splice(0, Infinity, ...hidden);
      Object.assign(TrailsGenerators.options().trails, options);
    }
  });

  it("generators with string and hash for options should generate symbol keys", () => {
    withBareConfig((c) => {
      c.generators((g) => {
        const configured = g as unknown as Record<string, (...args: unknown[]) => void>;
        configured.orm("data_mapper", { migration: false });
      });

      const expected = {
        trails: { orm: "data_mapper" },
        data_mapper: { migration: false },
      };

      expect(toHash(c.generators().options)).toEqual(expected);
    });
  });

  let appRoot: string;
  let previousAdapter: string | null;

  beforeEach(() => {
    appRoot = File.join(Dir.tmpdir(), `trails-generators-${SecureRandom.hex(8)}`);
    FileUtils.mkdirP(appRoot);
    registerChildProcessAdapter("application-generators-test", {
      ...getChildProcess(),
      spawnSync() {
        return { status: 0, signal: null, stdout: "", stderr: "" };
      },
      async system(_cmd, _env, args) {
        if (!args?.includes("--quiet")) stdout.write("3 files inspected, no offenses detected\n");
        return { pid: 1, status: 0, signal: null };
      },
    });
    previousAdapter = childProcessAdapterConfig.adapter;
    childProcessAdapterConfig.adapter = "application-generators-test";
  });

  afterEach(() => {
    childProcessAdapterConfig.adapter = previousAdapter;
    TrailsGenerators.afterGenerateCallbacks().length = 0;
    FileUtils.rmRf(appRoot);
  });

  function trails(...args: string[]): Promise<string> {
    const [, namespace, ...rest] = args;
    return capture(":stdout", () =>
      TrailsGenerators.invoke(namespace, rest, {
        destinationRoot: appRoot,
        behavior: "invoke",
      }),
    );
  }

  it("api only generators allow overriding generator options", () => {
    const hidden = [...TrailsGenerators.hiddenNamespaces()];
    const options = { ...TrailsGenerators.options().trails };
    try {
      withBareConfig((c) => {
        const g = c.generators() as ConfiguredGenerators;
        g.helper = true;
        c.apiOnly = true;
        g.templateEngine = "my_template";
        TrailsGenerators.configureBang(c.generators());
      });

      expect(TrailsGenerators.options().trails.api).toBeTruthy();
      expect(TrailsGenerators.options().trails.helper).toBeTruthy();
      expect(TrailsGenerators.options().trails.templateEngine).toBe("my_template");
    } finally {
      TrailsGenerators.hiddenNamespaces().splice(0, Infinity, ...hidden);
      TrailsGenerators.options().trails = options;
    }
  });

  it("api only generator generate mailer views", async () => {
    const hidden = [...TrailsGenerators.hiddenNamespaces()];
    const options = { ...TrailsGenerators.options().trails };
    const mailer = TrailsGenerators.options().mailer;
    try {
      withBareConfig((c) => {
        c.apiOnly = true;
        TrailsGenerators.configureBang(c.generators());
      });

      await trails("generate", "mailer", "notifier", "foo");
      expect(
        File.isExist(File.join(appRoot, "app/views/notifier-mailer/foo.text.tse")),
      ).toBeTruthy();
      expect(
        File.isExist(File.join(appRoot, "app/views/notifier-mailer/foo.html.tse")),
      ).toBeTruthy();
    } finally {
      TrailsGenerators.hiddenNamespaces().splice(0, Infinity, ...hidden);
      TrailsGenerators.options().trails = options;
      if (mailer === undefined) delete TrailsGenerators.options().mailer;
      else TrailsGenerators.options().mailer = mailer;
    }
  });

  it("generators with apply_eslint_autocorrect_after_generate!", async () => {
    withBareConfig((c) => {
      c.generators().applyEslintAutocorrectAfterGenerateBang();
      TrailsGenerators.configureBang(c.generators());
    });

    const output = await trails("generate", "model", "post", "title:string", "body:string");
    assertNoMatch(/3 files inspected, no offenses detected/, output);
  });

  it("generators with apply_eslint_autocorrect_after_generate! and pretend", async () => {
    withBareConfig((c) => {
      c.generators().applyEslintAutocorrectAfterGenerateBang();
      TrailsGenerators.configureBang(c.generators());
    });

    await assertNothingRaised(() =>
      trails("generate", "model", "post", "title:string", "body:string", "--pretend"),
    );
  });

  it(
    "generators aliases, options, templates and fallbacks on initialization",
    { timeout: 120_000 },
    async () => {
      await t.addToConfig(`
        const generators = this.config.generators() as unknown as Record<string, (...args: unknown[]) => void> & { fallbacks: Record<string, unknown>; templates: string[] };
        generators.trails({ aliases: { testFramework: "-w" } });
        generators.orm("data_mapper");
        generators.testFramework("rspec");
        generators.fallbacks.shoulda = "test_unit";
        generators.templates.push("some/where");
      `);

      await t.bootTrails();
      await Trails.application!.loadGenerators();

      expect(TrailsGenerators.options().trails.testFramework).toBe("rspec");
      expect(TrailsGenerators.aliases().trails.testFramework).toBe("-w");
      expect(TrailsGenerators.fallbacks()).toEqual({ shoulda: "test_unit" });
      expect(TrailsGenerators.templatesPath()).toEqual(["some/where"]);
    },
  );

  it("ARGV is populated", { timeout: 120_000 }, async () => {
    await t.bootTrails();
    await Trails.application!.loadGenerators();

    class CheckArgvGenerator extends GeneratorsBase {
      static {
        this.methodAdded("checkExpected");
      }

      checkExpected(): void {
        if (ARGV[0] !== "expected") throw new RuntimeError("ARGV.first is not expected");
      }
    }
    constSet(
      constGet(Object, "Trails::Generators") as object,
      "CheckArgvGenerator",
      CheckArgvGenerator,
    );
    DescendantsTracker.registerSubclass(GeneratorsBase, CheckArgvGenerator);

    await quietly(() => commandInvoke("generate", ["check_argv", "expected"]));
  });

  it("help does not show hidden namespaces and hidden commands", { timeout: 120_000 }, async () => {
    let output = await t.trails("generate", "--help");
    assertNoMatch("active-record:migration", output);
    assertNoMatch("credentials", output);

    output = await t.trails("destroy", "--help");
    assertNoMatch("active-record:migration", output);
  });

  it("skip collision check", { timeout: 120_000 }, async () => {
    await t.trails("generate", "model", "post", "title:string");

    let output = await t.trails("generate", "model", "post", "title:string", "body:string");
    assertMatch(/The name 'Post' is either already used in your application or reserved/, output);

    output = await t.trails(
      "generate",
      "model",
      "post",
      "title:string",
      "body:string",
      "--skip-collision-check",
    );
    assertNoMatch(/The name 'Post' is either already used in your application or reserved/, output);
  });

  it("force", { timeout: 120_000 }, async () => {
    await t.trails("generate", "model", "post", "title:string");

    let output = await t.trails("generate", "model", "post", "title:string", "body:string");
    assertMatch(/The name 'Post' is either already used in your application or reserved/, output);

    output = await t.trails("generate", "model", "post", "title:string", "body:string", "--force");
    assertNoMatch(/The name 'Post' is either already used in your application or reserved/, output);
  });

  // PERMANENT-SKIP: CLAUDE.md, "Runtime facts Node does not expose" (`fork`): the after_generate block is registered in the test process and reaches `rails generate` only through the forked child's copy of its heap.
  it.skip("generators with after_generate callback", () => {});
});
