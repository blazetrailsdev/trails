import { block, fetch } from "@blazetrails/ruby-compat/hash";
import { rbObjAsString, rtest } from "@blazetrails/ruby-compat/object";
import { Shellwords } from "@blazetrails/ruby-compat/shellwords";
import { EmberCli } from "./ember-cli.js";
import type { PathSet } from "./path-set.js";
import { Terrapin } from "./terrapin/terrapin.js";

export class Command {
  private readonly options: Record<string, unknown>;
  private readonly paths: PathSet;

  constructor({ paths, options = {} }: { paths: PathSet; options?: object }) {
    this.paths = paths;
    this.options = options as Record<string, unknown>;
  }

  test(): string {
    const line = new Terrapin.CommandLine(
      this.executable(this.paths.ember()),
      "test --environment test",
    );

    return line.command();
  }

  build({ watch = false }: { watch?: boolean } = {}): string {
    if (this.paths.isVite()) {
      return this.viteBuild();
    } else {
      return this.emberBuild({ watch });
    }
  }

  devServer({ host, port }: { host: string; port: number }): string {
    const line = new Terrapin.CommandLine(
      this.executable(this.paths.vite()),
      ["--host :host", "--port :port", "--strictPort", "--clearScreen false"].join(" "),
    );

    return line.command({ host, port: String(port) });
  }

  /** @internal */
  private executable(path: unknown): string {
    return Shellwords.escape(rbObjAsString(path));
  }

  /** @internal */
  private processWatcher(): unknown {
    return fetch(
      this.options,
      "watcher",
      block(() => EmberCli.configuration().watcher),
    );
  }

  /** @internal */
  private isSilent(): boolean {
    return rtest(
      fetch(
        this.options,
        "silent",
        block(() => false),
      ),
    );
  }

  /** @internal */
  private buildEnvironment(): string {
    if (EmberCli.env() === "production") {
      return "production";
    } else {
      return "development";
    }
  }

  /** @internal */
  private viteBuild(): string {
    const line = new Terrapin.CommandLine(
      this.executable(this.paths.vite()),
      [
        "build",
        "--mode :mode",
        "--outDir :outputPath",
        "--emptyOutDir",
        this.isSilent() ? "--logLevel error" : null,
      ]
        .filter((arg) => arg != null)
        .join(" "),
    );

    return line.command({
      mode: this.buildEnvironment(),
      outputPath: this.paths.dist(),
    });
  }

  /** @internal */
  private emberBuild({ watch = false }: { watch?: boolean } = {}): string {
    const line = new Terrapin.CommandLine(
      this.executable(this.paths.ember()),
      [
        "build",
        watch ? "--watch" : null,
        watch && rtest(this.processWatcher()) ? "--watcher :watcher" : null,
        this.isSilent() ? "--silent" : null,
        "--environment :environment",
        "--output-path :outputPath",
      ]
        .filter((arg) => arg != null)
        .join(" "),
    );

    return line.command({
      environment: this.buildEnvironment(),
      outputPath: this.paths.dist(),
      watcher: this.processWatcher(),
    });
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Command, null, "EmberCli::Command"]]);
