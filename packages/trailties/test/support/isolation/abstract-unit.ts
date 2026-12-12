import { openSync } from "node:fs";
import { rbCloexecDup2 } from "@blazetrails/ruby-compat/fork-children";
import { STDERR } from "@blazetrails/ruby-compat/io";
import { rbPipe } from "@blazetrails/ruby-compat/fork-pipe";
import { isForkingEnv } from "@blazetrails/activesupport/testing/isolation";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { classModule } from "@blazetrails/ruby-compat/class-module";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { getFs } from "@blazetrails/ruby-compat/fs-adapter";
import { extend, include } from "@blazetrails/ruby-compat/include";
import { rbFBackquote } from "@blazetrails/ruby-compat/kernel-system";
import { rbFRequireFile } from "@blazetrails/ruby-compat/load";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { Process } from "@blazetrails/ruby-compat/process";
import {
  SystemExit,
  env as ENV,
  exitBang,
  rbArgv,
  setEnv,
  setSourceMapsSupport,
} from "@blazetrails/ruby-compat/process-adapter";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Shellwords } from "@blazetrails/ruby-compat/shellwords";
import { Dependencies } from "@blazetrails/activesupport";
import { MethodCallAssertions } from "@blazetrails/activesupport/testing/method-call-assertions";
import { Stream } from "@blazetrails/activesupport/testing/stream";
import { assert, assertEqual, assertMatch } from "@blazetrails/activesupport/testing/assertions";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { MockRequest } from "@blazetrails/rack";
import { ConnectionAdapters } from "@blazetrails/activerecord";
import { YAML } from "@blazetrails/ruby-compat/yaml";
import { Application } from "../../../lib/application.js";
import { Configuration as TrailtieConfiguration } from "../../../lib/trailtie/configuration.js";
import type { EnvHelpers } from "../env-helpers.js";
import { Trails, _resetEnv } from "../../../lib/trails.js";
import { Paths, TRAILS_FRAMEWORK_ROOT } from "./paths.js";

export { Paths, TRAILS_FRAMEWORK_ROOT };

type RackResponse = [number, Record<string, string>, AsyncIterable<string> | Iterable<string>];
interface RackHost {
  call(env: Record<string, unknown>): Promise<RackResponse>;
}

async function puts(
  file: string,
  string: string | Uint8Array,
  mode: "w" | "a" | "wb" = "w",
): Promise<void> {
  const fs = getFs();
  if (string instanceof Uint8Array) {
    if (string.at(-1) === 0x0a) return await fs.writeFile!(file, string);
    const bytes = new Uint8Array(string.length + 1);
    bytes.set(string);
    bytes[string.length] = 0x0a;
    return await fs.writeFile!(file, bytes);
  }
  const prior = mode === "a" && (await fs.exists(file)) ? await fs.readFile(file, "utf-8") : "";
  await fs.writeFile!(file, prior + (string.endsWith("\n") ? string : `${string}\n`));
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type
export interface Rack extends Paths {}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class Rack {
  static readonly [classModule] = true;
  declare _app: RackHost | undefined;

  app(env = "production"): RackHost | Promise<RackHost> {
    if (this._app != null) return this._app;
    return (async () => {
      const oldEnv = ENV["TRAILS_ENV"];
      try {
        setEnv("TRAILS_ENV", env);
        _resetEnv();

        const environment = await this.appPath("config", "environment.ts");
        await rbFRequireFile(environment);

        return (this._app = Trails.application as unknown as RackHost);
      } finally {
        setEnv("TRAILS_ENV", oldEnv);
      }
    })();
  }

  async extractBody(response: RackResponse): Promise<string> {
    let body = "";
    for await (const chunk of response[2]) body += chunk;
    return body;
  }

  get(path: string): Promise<RackResponse> {
    return this._app!.call(MockRequest.envFor(path));
  }

  async assertWelcome(resp: RackResponse): Promise<void> {
    resp = rbFArray(resp) as RackResponse;

    assertEqual(200, resp[0]);
    assertMatch("text/html", hashAref(resp[1], "content-type") as string);
    assertMatch("charset=utf-8", hashAref(resp[1], "content-type") as string);
    assert(/Trails version:/.test(await this.extractBody(resp)));
  }
}

export class Bukkit {
  path: string;

  constructor(path: string) {
    this.path = path;
  }

  async write(file: string, string: string): Promise<void> {
    const path = `${this.path}/${file}`;
    await FileUtils.mkdirPAsync(File.dirname(path));
    await puts(path, string);
  }

  async delete(file: string): Promise<void> {
    await getFs().unlink!(`${this.path}/${file}`);
  }
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface Generation extends Paths, EnvHelpers {
  _app: RackHost | undefined;
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class Generation {
  static readonly [classModule] = true;
  static readonly Bukkit = Bukkit;
  declare _prevTrailsAppClass: typeof Application.appClass;
  declare _prevTrailsApplication: typeof Trails.application;
  declare _prevTrailsEnv: string | undefined;
  declare _prevAppMiddleware: typeof TrailtieConfiguration._appMiddleware;
  declare _prevTrailtieOptions: [Record<string, unknown>, Record<string, unknown>][];

  /** @inventedArm if — PERMANENT */
  async buildApp(options: { initializers?: boolean; multiDb?: boolean } = {}): Promise<void> {
    const fs = getFs();
    this._prevTrailsAppClass = Application.appClass;
    this._prevTrailsApplication = Trails.application;
    Application.appClass = null;
    Trails.application = null;
    this._prevAppMiddleware = TrailtieConfiguration._appMiddleware;
    TrailtieConfiguration._appMiddleware = undefined;
    this._prevTrailtieOptions = Object.values(TrailtieConfiguration._options)
      .filter(
        (options): options is Record<string, unknown> =>
          typeof options === "object" && options !== null,
      )
      .map((options) => [options, { ...options }]);

    if (!Object.hasOwn(this, "_prevTrailsEnv")) this._prevTrailsEnv = ENV["TRAILS_ENV"];
    setEnv("TRAILS_ENV", "development");
    _resetEnv();

    const appPath = await this.appPath();
    await FileUtils.rmRfAsync(appPath);
    await FileUtils.cpRAsync(this.appTemplatePath(), appPath);

    if (!options.initializers) {
      for (const initializer of await Dir.globAsync(
        File.join(appPath, "config/initializers/**/*.ts"),
      )) {
        await fs.unlink!(initializer);
      }
    }

    const routes = await fs.readFile(File.join(appPath, "config/routes.ts"), "utf-8");
    const match = /(\n\s*\}\);\s*)$/.exec(routes);
    if (match) {
      await puts(
        File.join(appPath, "config/routes.ts"),
        `import { ActionDispatch } from "@blazetrails/actionpack";\n` +
          routes.slice(0, match.index) +
          `\nActionDispatch.deprecator().silence(() => this.match(":controller(/:action(/:id))(.:format)", { via: ":all" }));\n` +
          match[1],
      );
    }

    if (options.multiDb) {
      await puts(File.join(appPath, "config/database.ts"), this.multiDbDatabaseConfigs());
    } else {
      await puts(File.join(appPath, "config/database.ts"), this.defaultDatabaseConfigs());
    }

    await this.addToConfig(`
        this.config.hosts.push(() => true);
        this.config.eagerLoad = false;
        this.config.sessionStore(":cookie_store", { key: "_myapp_session" });
        this.config.cacheStore = ":memory_store";
        this.config.activeSupport.deprecation = "log";
        this.config.actionController.allowForgeryProtection = false;
`);

    await this.addToEnvConfig(
      "development",
      "this.config.actionView.annotateRenderedViewWithFilenames = false;",
    );

    await this.removeFromEnvConfig(
      "development",
      "this\\.config\\.generators\\(\\)\\.applyEslintAutocorrectAfterGenerateBang\\(\\);",
    );
    await this.addToEnvConfig("production", `this.config.logLevel = "error";`);
  }

  async withUnhealthyDatabase<T>(block: () => T | Promise<T>): Promise<T> {
    await import("@blazetrails/activerecord/connection-adapters/sqlite3-adapter.js");

    const dumpPath = File.join(await this.appPath(), "db/schema_cache.yml");
    if (await File.isExistAsync(dumpPath)) {
      const schemaCache = (await ConnectionAdapters.SchemaCache._loadFrom(dumpPath))!;
      Object.assign(schemaCache, {
        _databaseVersion: new ConnectionAdapters.AbstractAdapter.Version("8.8.8"),
      });
      await File.writeAsync(dumpPath, YAML.dump(schemaCache));
    }

    return this.switchEnv("DATABASE_URL", "mysql2://127.0.0.1:1", block);
  }

  async makeBasicApp(block?: (app: typeof Application) => unknown): Promise<void> {
    await import("../../../lib/trailties/action-controller.js");
    await import("../../../lib/trailties/action-view.js");

    const app = class RailtiesTestApp extends Application {};
    this._app = app as unknown as RackHost;
    Application.register(app);
    app.config.hosts.push(() => true);
    app.config.eagerLoad = false;
    app.config.sessionStore(":cookie_store", { key: "_myapp_session" });
    app.config.activeSupport.deprecation = "log";
    app.config.logLevel = "error";
    app.config.secretKeyBase = "b3c631c314c0bbca50c1b2843150fe33";

    if (block) await block(app);
    await app.instance().initializeBang();

    app
      .instance()
      .routes()
      .draw(function () {
        this.get("/", { to: "omg#index" });
      });

    const RackTest = await import("@blazetrails/rack-test");
    extend(this, RackTest.Methods);
  }

  async teardownApp(): Promise<void> {
    if (this._prevTrailsEnv != null) setEnv("TRAILS_ENV", this._prevTrailsEnv);
    if (this._prevTrailsAppClass != null) Application.appClass = this._prevTrailsAppClass;
    if (this._prevTrailsApplication != null) Trails.application = this._prevTrailsApplication;
    TrailtieConfiguration._appMiddleware = this._prevAppMiddleware;
    for (const [options, snapshot] of this._prevTrailtieOptions ?? []) {
      for (const key of Object.keys(options)) if (!(key in snapshot)) delete options[key];
      Object.assign(options, snapshot);
    }
    await FileUtils.rmRfAsync(await this.tmpPath());
  }

  defaultDatabaseConfigs(): string {
    return `
const defaults = { adapter: "sqlite3", pool: 5, timeout: 5000 };
export default {
  development: { ...defaults, database: "storage/development.sqlite3" },
  test: { ...defaults, database: "storage/test.sqlite3" },
  production: { ...defaults, database: "storage/production.sqlite3" },
};
`;
  }

  multiDbDatabaseConfigs(): string {
    return `
const defaults = { adapter: "sqlite3", pool: 5, timeout: 5000, variables: { statement_timeout: 1000 } };
const env = (name) => ({
  primary: { ...defaults, database: \`storage/\${name}.sqlite3\` },
  primary_readonly: { ...defaults, database: \`storage/\${name}.sqlite3\`, replica: true },
  animals: {
    ...defaults,
    database: \`storage/\${name}_animals.sqlite3\`,
    migrationsPaths: "db/animals_migrate",
  },
  animals_readonly: {
    ...defaults,
    database: \`storage/\${name}_animals.sqlite3\`,
    migrationsPaths: "db/animals_migrate",
    replica: true,
  },
});
export default { development: env("development"), test: env("test"), production: env("production") };
`;
  }

  async simpleController(): Promise<void> {
    await this.controller(
      "foo",
      `
        import { ApplicationController } from "./application-controller.ts";
        export class FooController extends ApplicationController {
          async index() {
            await this.render({ plain: "foo" });
          }
        }
`,
    );

    await this.appFile(
      "config/routes.ts",
      `
        import { Trails } from "@blazetrails/trailties";
        Trails.application.routes().draw(function () {
          this.get(":controller(/:action)");
        });
`,
    );
  }

  /** @missingRailsCall unshift — PERMANENT */
  async engine(name: string, block?: (bukkit: Bukkit) => unknown): Promise<Bukkit> {
    const fs = getFs();
    const appPath = await this.appPath();
    const dir = `${appPath}/random/${name}`;
    await FileUtils.mkdirPAsync(dir);

    const app = (await fs.readFile(File.join(appPath, "config/application.ts"), "utf-8")).split(
      "\n",
    );
    app.splice(8, 0, `await import(${rbInspect(File.join(dir, "lib", `${name}.ts`))});`);

    await fs.writeFile!(File.join(appPath, "config/application.ts"), app.join("\n"));

    const bukkit = new Bukkit(dir);
    if (block != null) await block(bukkit);
    return bukkit;
  }

  async bootTrails(): Promise<void> {
    const environment = await this.appPath("config", "environment.ts");
    await rbFRequireFile(environment);
  }

  async trails(
    ...args: (string | unknown[] | { allowFailure?: boolean; stderr?: boolean })[]
  ): Promise<string> {
    const last = args.at(-1);
    const { allowFailure = false, stderr = false } =
      last != null && typeof last === "object" && !Array.isArray(last)
        ? (args.pop() as { allowFailure?: boolean; stderr?: boolean })
        : {};
    const argv = args.flat(Infinity);

    const command = `bin/trails ${Shellwords.join(argv)}${stderr ? "" : " 2>&1"}`;

    let fork = isForkingEnv();

    if (argv[0] === "t" || argv.some((arg) => /^test(:|$)/.test(String(arg)))) fork = false;

    let output: string;
    if (fork) {
      const appPath = await this.appPath();
      const [outRead, outWrite] = rbPipe();
      const [errRead, errWrite] = stderr ? rbPipe() : [null, outWrite];

      const pid = await Process.fork(async () => {
        outRead.close();
        errRead?.close();

        rbCloexecDup2(openSync("/dev/null", "r"), 0);
        rbCloexecDup2(outWrite.fileno(), 1);
        rbCloexecDup2(errWrite.fileno(), 2);

        _resetEnv();

        Reflect.deleteProperty(Error, "prepareStackTrace");
        setSourceMapsSupport(true);
        Dir.chdir(appPath);

        rbArgv().splice(0, Infinity, ...argv.map(String));
        try {
          await import(`${appPath}/bin/trails`);
        } catch (error) {
          if (error instanceof SystemExit) throw error;
          const { name, message } = error as Error;
          errWrite.puts(`${name}: ${message}`);
          exitBang(1);
        }
      });

      outWrite.close();

      if (errRead) {
        errWrite.close();

        STDERR.write(await errRead.readAsync());
        errRead.close();
      }

      output = (await outRead.readAsync()) as string;
      outRead.close();

      await Process.wait(pid);
    } else {
      setEnv("BOOTSNAP_CACHE_DIR", this.bootsnapCachePath());
      try {
        output = await rbFBackquote(`cd ${await this.appPath()}; ${command}`);
      } finally {
        setEnv("BOOTSNAP_CACHE_DIR", undefined);
      }
    }

    if (!allowFailure && !Process.lastStatus!.isSuccess()) {
      throw new RuntimeError(
        `trails command failed (${Process.lastStatus!.exitstatus()}): ${command}\n${output}`,
      );
    }

    return output;
  }

  async addToTopOfConfig(str: string): Promise<void> {
    const appPath = await this.appPath();
    const environment = await getFs().readFile(
      File.join(appPath, "config/application.ts"),
      "utf-8",
    );
    const match = /(extends Trails\.Application \{\s*static \{\s*)/.exec(environment);
    if (match) {
      await puts(
        File.join(appPath, "config/application.ts"),
        environment.slice(0, match.index) +
          match[1] +
          `\n${str}\n` +
          environment.slice(match.index + match[0].length),
      );
    }
  }

  async addToConfig(str: string): Promise<void> {
    const appPath = await this.appPath();
    const environment = await getFs().readFile(
      File.join(appPath, "config/application.ts"),
      "utf-8",
    );
    if (/^\s*(?:const .*=\s*)?await\b/m.test(str)) {
      const declaration = environment.search(/\ndeclare module /);
      const at = declaration === -1 ? environment.length : declaration;
      await puts(
        File.join(appPath, "config/application.ts"),
        environment.slice(0, at) + `\n${str}\n` + environment.slice(at),
      );
      return;
    }
    const match = /\n\s*\}\n\}\n/.exec(environment);
    if (match) {
      await puts(
        File.join(appPath, "config/application.ts"),
        environment.slice(0, match.index) + `\n${str}\n` + environment.slice(match.index),
      );
    }
  }

  async addToEnvConfig(env: string, str: string): Promise<void> {
    const file = File.join(await this.appPath(), "config/environments", `${env}.ts`);
    const environment = await getFs().readFile(file, "utf-8");
    const match = /(\n\s*\}\);\s*)$/.exec(environment);
    if (match) {
      await puts(file, environment.slice(0, match.index) + `\n${str}\n` + match[1]);
    }
  }

  async removeFromConfig(str: string): Promise<void> {
    await this.removeFromFile(File.join(await this.appPath(), "config/application.ts"), str);
  }

  async removeFromEnvConfig(env: string, str: string): Promise<void> {
    await this.removeFromFile(
      File.join(await this.appPath(), "config/environments", `${env}.ts`),
      str,
    );
  }

  async removeFromFile(file: string, str: string): Promise<void> {
    const contents = await getFs().readFile(file, "utf-8");
    await getFs().writeFile!(file, contents.replace(new RegExp(str, "g"), ""));
  }

  async appFile(
    path: string,
    contents: string | Uint8Array,
    mode: "w" | "a" | "wb" = "w",
  ): Promise<string> {
    const fileName = `${await this.appPath()}/${path}`;
    await FileUtils.mkdirPAsync(File.dirname(fileName));
    await puts(fileName, contents, mode);
    return fileName;
  }

  async appDir(path: string): Promise<void> {
    await FileUtils.mkdirPAsync(`${await this.appPath()}/${path}`);
  }

  async removeFile(path: string): Promise<void> {
    await FileUtils.rmRfAsync(`${await this.appPath()}/${path}`);
  }

  controller(name: string, contents: string): Promise<string> {
    return this.appFile(File.join("app/controllers", `${name}-controller.ts`), contents);
  }

  /** @missingRailsCall reject! — PERMANENT */
  async useFrameworks(arr: string[]): Promise<void> {
    const toRemove = [
      "actionmailer",
      "activerecord",
      "activestorage",
      "activejob",
      "actionmailbox",
    ].filter((framework) => !arr.includes(framework));

    if (toRemove.includes("activerecord")) {
      await this.removeFromConfig("this\\.config\\.activeRecord.*");
    }
  }

  async usePostgresql({ multiDb = false }: { multiDb?: boolean } = {}): Promise<string> {
    const databaseName = `railties_${Process.pid}`;
    if (multiDb) {
      await puts(
        File.join(await this.appPath(), "config/database.ts"),
        `const defaults = { adapter: "postgresql", pool: 5 };
export default {
  development: {
    primary: { ...defaults, database: "${databaseName}_test" },
    animals: {
      ...defaults,
      database: "${databaseName}_animals_test",
      migrationsPaths: "db/animals_migrate",
    },
  },
};
`,
      );
    } else {
      await puts(
        File.join(await this.appPath(), "config/database.ts"),
        `const defaults = { adapter: "postgresql", pool: 5 };
export default {
  development: { ...defaults, database: "${databaseName}_development" },
  test: { ...defaults, database: "${databaseName}_test" },
};
`,
      );
    }
    return databaseName;
  }

  async useMysql2({ multiDb = false }: { multiDb?: boolean } = {}): Promise<string> {
    const databaseName = `railties_${Process.pid}`;
    if (multiDb) {
      await puts(
        File.join(await this.appPath(), "config/database.ts"),
        `import { env } from "@blazetrails/ruby-compat";
const defaults = {
  adapter: "mysql2",
  pool: 5,
  username: "root",
  ...(env.MYSQL_HOST != null ? { host: env.MYSQL_HOST } : {}),
  ...(env.MYSQL_SOCK != null ? { socket: env.MYSQL_SOCK } : {}),
};
export default {
  development: {
    primary: { ...defaults, database: "${databaseName}_test" },
    animals: {
      ...defaults,
      database: "${databaseName}_animals_test",
      migrationsPaths: "db/animals_migrate",
    },
  },
};
`,
      );
    } else {
      await puts(
        File.join(await this.appPath(), "config/database.ts"),
        `import { env } from "@blazetrails/ruby-compat";
const defaults = {
  adapter: "mysql2",
  pool: 5,
  username: "root",
  ...(env.MYSQL_HOST != null ? { host: env.MYSQL_HOST } : {}),
  ...(env.MYSQL_SOCK != null ? { socket: env.MYSQL_SOCK } : {}),
};
export default {
  development: { ...defaults, database: "${databaseName}_development" },
  test: { ...defaults, database: "${databaseName}_test" },
};
`,
      );
    }
    return databaseName;
  }
}

export class Reload {
  static readonly [classModule] = true;

  reload(): Promise<void> {
    return Dependencies.clear();
  }
}

export const TestHelpers = { Paths, Rack, Generation, Reload };

include(TestCase, Paths);
include(TestCase, Rack);
include(TestCase, Generation);
include(TestCase, Reload);
include(TestCase, Stream);
include(TestCase, MethodCallAssertions);

async function withEnv<T>(
  this: TestCase,
  env: Record<string, string>,
  block: () => T | Promise<T>,
): Promise<T> {
  try {
    for (const [k, v] of Object.entries(env)) setEnv(k, v);
    return await block();
  } finally {
    for (const k of Object.keys(env)) setEnv(k, undefined);
  }
}
TestCase.prototype.withEnv = withEnv;

declare module "@blazetrails/activesupport/test-case" {
  interface TestCase {
    withEnv: typeof withEnv;
  }
}
