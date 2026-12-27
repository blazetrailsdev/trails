import { excSetBacktrace } from "@blazetrails/ruby-compat/backtrace-location";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import type { Pathname } from "@blazetrails/ruby-compat/pathname";
import { chomp } from "@blazetrails/ruby-compat/string/chomp";
import { rbFSleep } from "@blazetrails/ruby-compat/thread";
import { BuildError } from "./errors.js";
import type { PathSet } from "./path-set.js";

export class BuildMonitor {
  private readonly name: string | null;
  private readonly paths: PathSet;

  constructor(name: string | null, paths: PathSet) {
    this.name = name;
    this.paths = paths;
  }

  async checkBang(): Promise<true> {
    if (await this.isHasBuildErrors()) {
      await this.raiseBuildErrorBang();
    }

    return true;
  }

  async reset(): Promise<void> {
    if (this.isErrorFileExists()) {
      await this.errorFile().delete();
    }
  }

  async waitBang(): Promise<void> {
    for (;;) {
      await this.checkBang();
      if (this.isComplete()) break;
      await rbFSleep(0.1);
    }
  }

  /** @internal */
  private isComplete(): boolean {
    return !this.paths.lockfile().isExist();
  }

  /** @internal */
  private isErrorFileExists(): boolean {
    return this.errorFile().isExist() && this.errorFile().isSize() != null;
  }

  /** @internal */
  private async buildErrors(): Promise<string[]> {
    return (await this.errorLines())
      .map((line) => chomp(line))
      .filter((line) => !this.isBlankOrBacktrace(line))
      .filter((line) => !this.isDeprecationWarning(line))
      .filter((line) => !this.isBuildingNotice(line));
  }

  /** @internal */
  private async isHasBuildErrors(): Promise<boolean> {
    return (await this.buildErrors()).some((error) => error != null);
  }

  /** @internal */
  private isBlankOrBacktrace(line: string): boolean {
    return /(^\s*$|^\s{4}at .+$)/m.test(line);
  }

  /** @internal */
  private isDeprecationWarning(line: string): boolean {
    // eslint-disable-next-line no-control-regex
    return /^(\x1b[^\s]+)?DEPRECATION:/m.test(line);
  }

  /** @internal */
  private isBuildingNotice(line: string): boolean {
    // eslint-disable-next-line no-control-regex
    return /^(\x1b[^\s]+)?.\s(\x1b[^\s]+)?Building/m.test(line);
  }

  /** @internal */
  private async errorLines(): Promise<string[]> {
    if (this.isErrorFileExists()) {
      return this.errorFile().readlines();
    } else {
      return [""];
    }
  }

  /** @internal */
  private errorFile(): Pathname {
    return this.paths.buildErrorFile();
  }

  /** @internal */
  private async raiseBuildErrorBang(): Promise<never> {
    const errors = await this.buildErrors();
    const message = `${rbInspect(this.name)} has failed to build: ${errors.join("\n")}`;

    const error = new BuildError(message);
    excSetBacktrace(error, errors);

    throw error;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => BuildMonitor, null, "EmberCli::BuildMonitor"]]);
