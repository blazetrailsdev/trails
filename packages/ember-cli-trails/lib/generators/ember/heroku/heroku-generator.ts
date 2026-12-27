import "../../../constants.ember-heroku-heroku-generator.generated.js";
import { File } from "@blazetrails/ruby-compat/file";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Pathname } from "@blazetrails/ruby-compat/pathname";
import { Base } from "@blazetrails/trailties/generators";
import type { App } from "../../../app.js";
import { EmberCli } from "../../../ember-cli.js";

export class HerokuGenerator extends Base {
  static {
    this.sourceRoot(File.expandPath("../templates", import.meta.filename));

    this.namespace("ember:heroku");
    this.methodAdded("copyPackageJsonFile");
    this.methodAdded("identifyAsYarnProject");
    this.methodAdded("identifyAsPnpmProject");
  }

  private _nodeEngine?: string | null;
  private _packageManagerSpec?: string | null;

  async copyPackageJsonFile(): Promise<void> {
    await this.template("package.json.tse", "package.json");
  }

  async identifyAsYarnProject(): Promise<void> {
    if (EmberCli.isAny((app) => app.isYarn())) {
      await this.template("yarn.lock.tse", "yarn.lock");
    }
  }

  async identifyAsPnpmProject(): Promise<void> {
    if (EmberCli.isAny((app) => app.isPnpm())) {
      await this.template("pnpm-lock.yaml.tse", "pnpm-lock.yaml");
    }
  }

  /** @internal */
  async nodeEngine(): Promise<string | null> {
    if (this._nodeEngine === undefined) {
      this._nodeEngine = await this.sharedDeclaration("engines.node", (app) => app.nodeEngine());
    }

    return this._nodeEngine;
  }

  /** @internal */
  async packageManagerSpec(): Promise<string | null> {
    if (this._packageManagerSpec === undefined) {
      this._packageManagerSpec = await this.sharedDeclaration("packageManager", (app) =>
        app.packageManagerSpec(),
      );
    }

    return this._packageManagerSpec;
  }

  /** @internal */
  private async sharedDeclaration(
    field: string,
    block: (app: App) => Promise<string | null>,
  ): Promise<string | null> {
    const declared = [
      ...new Set(
        (await Promise.all(this.apps().map((app) => block(app)))).filter((value) => value != null),
      ),
    ];

    if (declared.length > 1) {
      this.sayStatus(
        "conflict",
        `Ember applications declare different \`${field}\` (${declared.join(", ")}); pin one in package.json by hand`,
        ":red",
      );

      return null;
    } else {
      return declared[0] ?? null;
    }
  }

  /** @internal */
  cacheDirectories(): string[] {
    return this.allCachedDirectories().map((cachedDirectory) =>
      cachedDirectory.relativePathFrom(TopLevel.Trails!.root()!).toString(),
    );
  }

  /** @internal */
  private allCachedDirectories(): Pathname[] {
    return [...this.appSpecificCachedDirectories(), ...this.projectRootCachedDirectories()];
  }

  /** @internal */
  private appSpecificCachedDirectories(): Pathname[] {
    return this.apps().flatMap((app) => app.cachedDirectories());
  }

  /** @internal */
  private projectRootCachedDirectories(): Pathname[] {
    return [TopLevel.Trails!.root()!.join("node_modules")];
  }

  /** @internal */
  private apps(): App[] {
    return [...EmberCli.apps().values()];
  }
}
