import type { BrowserType, LaunchOptions } from "playwright";
import { File } from "@blazetrails/ruby-compat/file";
import { Gem } from "@blazetrails/ruby-compat/gem";
import { requirePlaywright } from "./driver.js";

/** @noRailsEquivalent PERMANENT */
export const serviceDriverPath = new Map<BrowserType, string>();

export class Browser {
  readonly name: string | undefined;
  private _options: LaunchOptions | undefined;

  constructor(name: string | undefined) {
    this.name = name;
  }

  get type(): string | undefined {
    switch (this.name) {
      case "headless_chrome":
        return "chrome";
      case "headless_firefox":
        return "firefox";
      default:
        return this.name;
    }
  }

  get options(): LaunchOptions | undefined {
    if (this._options == null) {
      switch (this.type) {
        case "chrome":
          this._options = this.defaultChromeOptions();
          break;
        case "firefox":
          this._options = this.defaultFirefoxOptions();
          break;
      }
    }
    return this._options;
  }

  configure<T>(block?: (options: LaunchOptions | undefined) => T): T | undefined {
    if (block) return block(this.options);
  }

  /** @missingRailsArgs resolve_driver_path — PERMANENT */
  async preload(): Promise<void> {
    switch (this.type) {
      case "chrome":
        await this.resolveDriverPath((await requirePlaywright()).chromium as BrowserType);
        break;
      case "firefox":
        await this.resolveDriverPath((await requirePlaywright()).firefox as BrowserType);
        break;
    }
  }

  /**
   * @internal
   * @missingRailsCall new — PERMANENT
   */
  private defaultChromeOptions(): LaunchOptions {
    const options: LaunchOptions = { args: [], headless: false };
    options.args!.push("--disable-search-engine-choice-screen");
    if (this.name === "headless_chrome") {
      options.args!.push("--headless");
      options.headless = true;
    }
    if (Gem.isWinPlatform()) options.args!.push("--disable-gpu");
    return options;
  }

  /**
   * @internal
   * @missingRailsCall new — PERMANENT
   */
  private defaultFirefoxOptions(): LaunchOptions {
    const options: LaunchOptions = { args: [], headless: false };
    if (this.name === "headless_firefox") {
      options.args!.push("-headless");
      options.headless = true;
    }
    return options;
  }

  /**
   * @internal
   * @missingRailsCall path — PERMANENT
   * @inventedArm throw — PERMANENT
   * @inventedArm isExistAsync — PERMANENT
   */
  private async resolveDriverPath(namespace: BrowserType): Promise<void> {
    let driverPath = serviceDriverPath.get(namespace);
    if (driverPath == null) {
      driverPath = namespace.executablePath();
      if (!(await File.isExistAsync(driverPath))) {
        throw new Error(`Executable doesn't exist at ${driverPath}`);
      }
      this.options!.executablePath = driverPath;
    }
    serviceDriverPath.set(namespace, driverPath);
  }
}
