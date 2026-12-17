import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { File } from "@blazetrails/ruby-compat/file";
import { assertNoMatch, assertNothingRaised } from "@blazetrails/activesupport/testing/assertions";
import { Configuration } from "../../lib/application/configuration.js";
import type { Generators } from "../../lib/configuration.js";
import { Generators as TrailsGenerators } from "../../lib/generators.js";
import { Base as ThorBase } from "@blazetrails/thor/shell";
import { Basic } from "@blazetrails/thor/shell/basic";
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

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface GeneratorsTestCase extends Generation {}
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

describe("GeneratorsTest", { timeout: 120_000 }, () => {
  let t: GeneratorsTestCase;

  beforeEach(async () => {
    t = new GeneratorsTestCase("test");
    await t.buildApp();
  });

  afterEach(() => t.teardownApp());

  it("allow running plugin new generator inside Rails app directory", async () => {
    await t.trails("plugin", "new", "vendor/plugins/bukkits");
    expect(
      File.isExist(
        File.join(await t.appPath(), "vendor/plugins/bukkits/test/dummy/config/application.ts"),
      ),
    ).toBeTruthy();
  });

  it("allow generating plugin inside Rails app directory", async () => {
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

  it("generators aliases, options, templates and fallbacks on initialization", async () => {
    await t.addToConfig(`
        const generators = this.config.generators() as unknown as Record<string, (...args: unknown[]) => void> & { fallbacks: Record<string, unknown>; templates: string[] };
        generators.trails({ aliases: { testFramework: "-w" } });
        generators.orm("data-mapper");
        generators.testFramework("rspec");
        generators.fallbacks.shoulda = "test-unit";
        generators.templates.push("some/where");
      `);

    await t.bootTrails();
    await Trails.application!.loadGenerators();

    expect(TrailsGenerators.options().trails.testFramework).toBe("rspec");
    expect(TrailsGenerators.aliases().trails.testFramework).toBe("-w");
    expect(TrailsGenerators.fallbacks()).toEqual({ shoulda: "test-unit" });
    expect(TrailsGenerators.templatesPath()).toEqual(["some/where"]);
  });

  it("generators no color on initialization", async () => {
    await t.addToConfig("this.config.generators().colorizeLogging = false;");

    await t.bootTrails();
    await Trails.application!.loadGenerators();

    expect(ThorBase.shell).toBe(Basic);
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

  it("api only generators hide assets, helper, js and css namespaces and set api option", async () => {
    await t.addToConfig("this.config.apiOnly = true;");

    await t.bootTrails();
    await Trails.application!.loadGenerators();

    expect(TrailsGenerators.hiddenNamespaces()).toContain("assets");
    expect(TrailsGenerators.hiddenNamespaces()).toContain("helper");
    expect(TrailsGenerators.hiddenNamespaces()).toContain("js");
    expect(TrailsGenerators.hiddenNamespaces()).toContain("css");
    expect(TrailsGenerators.options().trails.api).toBeTruthy();
    expect(TrailsGenerators.options().trails.assets).toBe(false);
    expect(TrailsGenerators.options().trails.helper).toBe(false);
    expect(TrailsGenerators.options().trails.templateEngine).toBeNull();
  });

  it("api only generators allow overriding generator options", async () => {
    await t.addToConfig(`
      (this.config.generators() as unknown as Record<string, unknown>).helper = true;
      this.config.apiOnly = true;
      (this.config.generators() as unknown as Record<string, unknown>).templateEngine = "my-template";
    `);

    await t.bootTrails();
    await Trails.application!.loadGenerators();

    expect(TrailsGenerators.options().trails.api).toBeTruthy();
    expect(TrailsGenerators.options().trails.helper).toBeTruthy();
    expect(TrailsGenerators.options().trails.templateEngine).toBe("my-template");
  });

  it("api only generator generate mailer views", async () => {
    await t.addToConfig("this.config.apiOnly = true;");

    await t.trails("generate", "mailer", "notifier", "foo");
    expect(
      File.isExist(File.join(await t.appPath(), "app/views/notifier-mailer/foo.text.tse")),
    ).toBeTruthy();
    expect(
      File.isExist(File.join(await t.appPath(), "app/views/notifier-mailer/foo.html.tse")),
    ).toBeTruthy();
  });

  it("ARGV is populated", async () => {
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

    await quietly(() =>
      assertNothingRaised(() => commandInvoke("generate", ["check-argv", "expected"])),
    );
  });

  it("help does not show hidden namespaces and hidden commands", async () => {
    let output = await t.trails("generate", "--help");
    assertNoMatch("active-record:migration", output);
    assertNoMatch("credentials", output);

    output = await t.trails("destroy", "--help");
    assertNoMatch("active-record:migration", output);
  });

  it("skip collision check", async () => {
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

  it("force", async () => {
    await t.trails("generate", "model", "post", "title:string");

    let output = await t.trails("generate", "model", "post", "title:string", "body:string");
    assertMatch(/The name 'Post' is either already used in your application or reserved/, output);

    output = await t.trails("generate", "model", "post", "title:string", "body:string", "--force");
    assertNoMatch(/The name 'Post' is either already used in your application or reserved/, output);
  });

  it("generators with after_generate callback", async () => {
    const modelFile = File.join(await t.appPath(), "app/models/post.ts");
    await t.addToConfig(`
const { travelTo } = await import("@blazetrails/activesupport/testing/time-helpers");
const { assertEqual } = await import("@blazetrails/activesupport/testing/assertions");
const { File: GeneratedFile } = await import("@blazetrails/ruby-compat/file");
Application.config.generators().afterGenerate((files) => {
  const expected = [
    "db/migrate/20000101000000_create_posts.ts",
    "app/models/post.ts",
    "test/models/post.test.ts",
    "test/fixtures/posts.yml",
    "app/controllers/posts-controller.ts",
    "app/views/posts/index.html.tse",
    "app/views/posts/edit.html.tse",
    "app/views/posts/show.html.tse",
    "app/views/posts/new.html.tse",
    "app/views/posts/_form.html.tse",
    "app/views/posts/_post.html.tse",
    "test/controllers/posts-controller.test.ts",
    "app/helpers/posts-helper.ts",
  ];
  assertEqual(expected, files);

  GeneratedFile.open("${modelFile}", "a", (f) => f.write("// Add comment to model"));
});
travelTo.call({}, new Date(Date.UTC(2000, 0, 1)));
`);

    await t.trails("generate", "scaffold", "post", "title:string");

    assertMatch(/\/\/ Add comment to model/, File.read(modelFile));
  });

  it("help hides test_unit when using another test_framework", async () => {
    await t.addToConfig('this.config.generators().testFramework("rspec");');

    const output = await t.trails("generate", "--help");
    assertNoMatch("test-unit", output);
  });

  it("generators with apply_eslint_autocorrect_after_generate!", async () => {
    await t.addToConfig("this.config.generators().applyEslintAutocorrectAfterGenerateBang();");

    const output = await t.trails("generate", "model", "post", "title:string", "body:string");
    assertNoMatch(/3 files inspected, no offenses detected/, output);
  });

  it("generators with apply_eslint_autocorrect_after_generate! and pretend", async () => {
    await t.addToConfig("this.config.generators().applyEslintAutocorrectAfterGenerateBang();");

    await assertNothingRaised(() =>
      t.trails("generate", "model", "post", "title:string", "body:string", "--pretend"),
    );
  });
});
