import "../../../constants.inertia-install-js-package-manager.generated.js";
import { isPresent } from "@blazetrails/activesupport";
import type { InstallGenerator } from "./install-generator.js";

export class JSPackageManager {
  static packageManagers(): string[] {
    return ["npm", "yarn", "bun", "pnpm"];
  }

  /** @internal */
  private _generator: InstallGenerator;
  /** @internal */
  private _name?: string | null;

  constructor(generator: InstallGenerator) {
    this._generator = generator;
  }

  async isPresent(): Promise<boolean> {
    return isPresent(await this.name());
  }

  async addDependencies(...args: [...dependencies: string[], options: { dev?: boolean }]) {
    const { dev = false } = args.pop() as { dev?: boolean };
    const dependencies = args as unknown as string[];
    const devFlag = dev ? " -D" : "";
    const options = this._generator.options.verbose ? "" : " --silent";
    await this._generator.inRoot(async () =>
      this._generator.run(`${await this.name()} add${devFlag} ${dependencies.join(" ")}${options}`),
    );
  }

  async name(): Promise<string | null> {
    return (this._name ??=
      this._generator.options.packageManager ?? (await this.detectPackageManager()));
  }

  /** @internal */
  private async detectPackageManager(): Promise<string | null> {
    if (!(await this.isFile("package.json"))) return null;

    if (await this.isFile("package-lock.json")) {
      return "npm";
    } else if (await this.isFile("bun.lockb")) {
      return "bun";
    } else if (await this.isFile("pnpm-lock.yaml")) {
      return "pnpm";
    } else {
      return "yarn";
    }
  }

  /** @internal */
  private isFile(...relativePath: string[]): Promise<boolean> {
    return this._generator.isFile(...relativePath);
  }
}
