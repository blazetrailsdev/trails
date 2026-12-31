import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generatedApp, type GeneratedApp } from "../support/generated-app.js";
import { TRAILS_FRAMEWORK_ROOT } from "../support/isolation/paths.js";

const VITE_JSON = {
  all: {
    sourceCodeDir: "app/javascript",
    viteBinPath: "node_modules/.bin/vite",
    packageManager: "pnpm",
  },
  test: { autoBuild: true, publicOutputDir: "vite-test" },
};

const CONTROLLER = `import { renderPane } from "../../services/pane.ts";
import { ApplicationController } from "./application-controller.ts";

export class PanesController extends ApplicationController {
  declare pane: string;

  show() {
    this.pane = renderPane();
  }
}
`;

const VIEW = `<%= this.pane %>
<%= await viteJavascriptTag("application") %>
`;

const DATABASE = `const env = (name) => ({
  primary: { adapter: "sqlite3", database: \`storage/\${name}.sqlite3\` },
  animals: {
    adapter: "sqlite3",
    database: \`storage/\${name}_animals.sqlite3\`,
    migrationsPaths: "db/animals_migrate",
  },
});
export default { development: env("development"), test: env("test") };
`;

const schema = (table: string) => `import { Schema } from "@blazetrails/activerecord";

await Schema.define({ version: 1 }, async (ctx) => {
  await ctx.createTable("${table}", (t) => {
    t.string("name");
  });
});
`;

const DATABASES = `import "../test-helper.ts";
import { expect, it } from "vitest";
import { Base } from "@blazetrails/activerecord";
import { env } from "@blazetrails/ruby-compat/process-adapter";

class AnimalsRecord extends Base {
  static {
    this.abstractClass = true;
  }
}
await AnimalsRecord.connectsTo({ database: { writing: ":animals" } });

it("has run the app's parallelizeSetup, with its number", () => {
  expect((globalThis as { setups?: string[] }).setups).toEqual([env.VITEST_POOL_ID]);
});

it("has its own databases", async () => {
  const worker = Number(env.VITEST_POOL_ID) - 1;
  for (const [klass, name, table] of [
    [Base, "test", "posts"],
    [AnimalsRecord, "test_animals", "dogs"],
  ] as const) {
    expect(klass.connectionDbConfig().database).toBe(\`storage/\${name}.sqlite3_\${worker}\`);
    expect(await klass.withConnection((conn) => conn.tableExists(table))).toBe(true);
  }
});
`;

const PARALLELIZE = `
const { TestCase: ParallelTestCase } = await import("@blazetrails/activesupport/test-case");
const { File: RbFile } = await import("@blazetrails/ruby-compat/file");
const setups: string[] = ((globalThis as { setups?: string[] }).setups = []);
ParallelTestCase.parallelizeSetup(async (worker) => {
  await Promise.resolve();
  setups.push(String(worker + 1));
});
ParallelTestCase.parallelizeTeardown((worker) => {
  RbFile.write("tmp/teardown-" + worker, "");
});
`;

const GLOBAL_SETUP = `  const { TestCase } = await import("@blazetrails/activesupport/test-case");
  const { File } = await import("@blazetrails/ruby-compat/file");
  TestCase.parallelizeBeforeFork(() => {
    File.write("tmp/before-fork", String(File.isExist("storage/test.sqlite3_0")));
  });
  TestCase.parallelizeTeardown((worker) => {
    File.write("tmp/parent-teardown", String(worker));
  });
  $&`;

const testFile = (imports: string, body: string) => `import "../test-helper.ts";
import { expect, it, vi } from "vitest";
import { IntegrationTest } from "@blazetrails/actionpack/testing";
${imports}

class PaneTest extends IntegrationTest {}

const showPane = async () => {
  const session = new PaneTest("test_pane");
  await session.beforeSetup();
  await session.get("/pane");
  expect(session.response.status, session.response.body).toBe(200);
  expect(session.response.body).toContain("/vite-test/assets/application-");
  return session.response.body;
};

${body}
`;

const RENDER = testFile(
  "",
  `it("renders", async () => expect(await showPane()).toContain("real pane"));`,
);

const MOCK = testFile(
  `vi.mock("../../services/pane.ts", () => ({ renderPane: () => "mocked pane" }));`,
  `it("reaches the app", async () => expect(await showPane()).toContain("mocked pane"));`,
);

const SPY = testFile(
  `import * as pane from "../../services/pane.ts";`,
  `it("reaches the app until it is restored", async () => {
  const stub = vi.spyOn(pane, "renderPane").mockReturnValue("stubbed pane");
  expect(await showPane()).toContain("stubbed pane");
  stub.mockRestore();
  expect(await showPane()).toContain("real pane");
});`,
);

describe("a generated app's parallel test suite", { timeout: 300_000 }, () => {
  let app: GeneratedApp;

  const write = (rel: string, body: string): void => {
    const file = File.join(app.root, rel);
    FileUtils.mkdirP(File.dirname(file));
    File.write(file, body);
  };

  const replace = (rel: string, from: RegExp, to: string): void => {
    const source = File.read(File.join(app.root, rel));
    expect(source).toMatch(from);
    write(rel, source.replace(from, to));
  };

  beforeAll(async () => {
    app = await generatedApp("suite");
    for (const [target, link] of [
      ["node_modules/.bin/vite", ".bin/vite"],
      ["packages/vite-trails/node_modules/vite-plugin-ruby", "vite-plugin-ruby"],
    ]) {
      FileUtils.lnS(
        File.join(TRAILS_FRAMEWORK_ROOT, target),
        File.join(app.root, "node_modules", link),
      );
    }
    replace(
      "vite.config.ts",
      /^import \{ defineConfig/m,
      'import RubyPlugin from "vite-plugin-ruby";\n$&',
    );
    replace("vite.config.ts", /^ +trailsPlugin\(\),/m, "$&\n    RubyPlugin(),");
    replace(
      "config/routes.ts",
      /^ +\/\/ Define your.*/m,
      'this.get("pane", { to: "panes#show" });',
    );
    replace(
      "vite.config.ts",
      /^ +projects: \[$/m,
      `$&
      {
        extends: true,
        test: {
          name: "setup-files",
          globalSetup: ["test/global-setup.ts"],
          setupFiles: ["test/test-helper.ts"],
          include: ["spec/integration/*.test.ts"],
        },
      },`,
    );
    write(
      "test/test-helper.ts",
      `${File.read(File.join(app.root, "test/test-helper.ts"))}${PARALLELIZE}`,
    );
    replace("test/global-setup.ts", /^ +await parallelize\(project\);/m, GLOBAL_SETUP);
    write("config/database.ts", DATABASE);
    write("db/schema.ts", schema("posts"));
    write("db/animals_schema.ts", schema("dogs"));
    write("config/vite.json", JSON.stringify(VITE_JSON));
    write("app/javascript/entrypoints/application.js", 'console.log("pane");\n');
    write("app/controllers/panes-controller.ts", CONTROLLER);
    write("app/views/panes/show.html.tse", VIEW);
    write("services/pane.ts", 'export const renderPane = (): string => "real pane";\n');
    for (const name of ["one", "two"]) write(`test/integration/${name}.test.ts`, RENDER);
    write("test/integration/mock.test.ts", MOCK);
    write("test/integration/spy.test.ts", SPY);
    for (const name of ["one", "two", "three"]) write(`test/models/${name}.test.ts`, DATABASES);
    write("spec/integration/spy.test.ts", SPY.replace("../test-helper", "../../test/test-helper"));
  }, 120_000);

  afterAll(() => app.remove());

  it("builds the Vite assets once and shows the booted app a stubbed module", async () => {
    const [output, passed] = await app.run(
      "env",
      "PARALLEL_WORKERS=4",
      "node_modules/.bin/vitest",
      "run",
      "--project=unit",
      "--project=setup-files",
      "--no-color",
    );
    expect(passed, output).toBe(true);
    expect(output).toMatch(/Tests +11 passed \(11\)/);
    const log = File.read(File.join(app.root, "log/test.log"));
    expect(log.match(/Building with Vite/g)).toHaveLength(1);
  });

  it("runs trails test with PARALLEL_WORKERS on a fresh checkout", async () => {
    FileUtils.rmRf(File.join(app.root, "storage"));
    FileUtils.mkdirP(File.join(app.root, "storage"));
    FileUtils.rmRf(File.join(app.root, "tmp"));
    FileUtils.mkdirP(File.join(app.root, "tmp"));
    const [output, passed] = await app.run(
      "env",
      "PARALLEL_WORKERS=2",
      "bin/trails",
      "test",
      "test/models",
    );
    expect(passed, output).toBe(true);
    expect(output).toMatch(/Running 6 tests in parallel using 2 processes/);
    for (const worker of [0, 1]) {
      expect(File.isExist(File.join(app.root, `tmp/teardown-${worker}`))).toBe(true);
    }
    expect(File.read(File.join(app.root, "tmp/before-fork"))).toBe("false");
    expect(File.read(File.join(app.root, "tmp/parent-teardown"))).toBe("undefined");
    expect(output).toMatch(/6 runs, \d+ assertions, 0 failures, 0 errors, 0 skips/);
  });
});
