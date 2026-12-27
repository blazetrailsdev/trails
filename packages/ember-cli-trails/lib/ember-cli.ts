import { Deprecation, isPresent } from "@blazetrails/activesupport";
import { isAny } from "@blazetrails/ruby-compat/enumerable";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { block, fetch } from "@blazetrails/ruby-compat/hash";
import { constSet } from "@blazetrails/ruby-compat/include";
import { KeyError } from "@blazetrails/ruby-compat/key-error";
import { rbInspect, TopLevel } from "@blazetrails/ruby-compat/object";
import type { Pathname } from "@blazetrails/ruby-compat/pathname";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import type { HashWithIndifferentAccess } from "@blazetrails/activesupport";
import type { App } from "./app.js";
import { Configuration } from "./configuration.js";
import { TestFailureError } from "./errors.js";
import { Helpers } from "./helpers.js";

let _deprecator: Deprecation | null = null;
let _root: Pathname | null = null;
let _env: string | null = null;

export const EmberCli = {
  name: "EmberCli",

  configure<T>(block: (configuration: Configuration) => T): T {
    return block(EmberCli.configuration());
  },

  configuration(): Configuration {
    return Configuration.instance();
  },

  deprecator(): Deprecation {
    return (_deprecator ??= new Deprecation("1.0", "ember-cli-trails"));
  },

  app(name: string): App {
    return fetch(
      EmberCli.apps(),
      name,
      block(() => {
        throw new KeyError(`${rbInspect(name)} app is not defined`);
      }),
    );
  },

  /** @noRailsEquivalent PERMANENT */
  get(name: string): App {
    return EmberCli.app(name);
  },

  apps(): HashWithIndifferentAccess<App> {
    return EmberCli.configuration().apps();
  },

  build(name: string): Promise<void> {
    return EmberCli.app(name).build();
  },

  isAny(...args: [((app: App) => unknown)?] | [pattern: unknown]): boolean {
    return isAny(EmberCli.apps().values(), ...args);
  },

  isSkip(): boolean {
    return isPresent(ENV["SKIP_EMBER"]);
  },

  async installDependenciesBang(): Promise<void> {
    await EmberCli.eachApp((app) => app.installDependencies());
  },

  async testBang(): Promise<void> {
    await EmberCli.eachApp(async (app) => {
      if (!(await app.test())) {
        throw new TestFailureError(`The Ember test suite failed for ${rbInspect(app.name)}`);
      }
    });
  },

  async compileBang(): Promise<void> {
    await EmberCli.cleanupBang();
    await EmberCli.eachApp((app) => app.compile());
  },

  root(): Pathname {
    if (_root == null) {
      const root = TopLevel.Trails!.root()!.join("tmp", "ember-cli");
      FileUtils.mkpath(root);
      _root = root;
    }
    return _root;
  },

  env(): string {
    return (_env ??= Helpers.currentEnvironment());
  },

  /** @internal */
  async cleanupBang(): Promise<void> {
    for (const tmpFile of await EmberCli.root().children()) {
      await FileUtils.rmRfAsync(tmpFile.toString());
    }
  },

  /** @internal */
  async eachApp(block: (app: App) => unknown): Promise<void> {
    for (const app of EmberCli.apps().values()) await block(app);
  },
};

constSet(TopLevel, "EmberCli", EmberCli);
