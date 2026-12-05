import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { partition } from "@blazetrails/ruby-compat/enumerable";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { File } from "@blazetrails/ruby-compat/file";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { exec } from "@blazetrails/ruby-compat/process-adapter";
import type { Config } from "./config.js";
import { IO } from "./io.js";
import { MissingExecutableError } from "./missing-executable-error.js";
import type { ViteAssets } from "./vite-assets.js";

export class Runner {
  /** @internal */
  private readonly _viteAssets: ViteAssets;

  constructor(viteAssets: ViteAssets) {
    this._viteAssets = viteAssets;
  }

  /** @missingRailsCall within_root — PERMANENT */
  async run(argv: string[], { exec: isExec = false }: { exec?: boolean } = {}): Promise<unknown> {
    try {
      const config = this.config();
      const cmd = await this.commandFor(argv);
      if (isExec) return exec(...cmd);

      const logOrNoop = config.hideBuildConsoleOutput
        ? null
        : (line: string) => this.logger.info("vite", () => line);
      return await IO.capture(...cmd, { chdir: config.root.toString(), withOutput: logOrNoop });
    } catch (error) {
      if (error instanceof Errno.ENOENT) throw new MissingExecutableError(error);
      throw error;
    }
  }

  /** @internal */
  private config(): Config {
    return this._viteAssets.config();
  }

  /** @internal */
  private get logger() {
    return this._viteAssets.logger;
  }

  /** @internal */
  private env(): Record<string, string> {
    return this._viteAssets.env();
  }

  /** @internal */
  private async commandFor(args: string[]): Promise<[Record<string, string>, ...string[]]> {
    const config = this.config();
    const cmd: [Record<string, string>, ...string[]] = [config.toEnv(this.env())];
    const [execArgs, viteArgs] = partition(args, (arg) => arg.startsWith("--node-options"));
    cmd.push(...(await this.viteExecutable(...execArgs)));
    cmd.push(...viteArgs);
    if (!(args.includes("--mode") || args.includes("-m"))) cmd.push("--mode", config.mode);
    return cmd;
  }

  /** @internal */
  private async viteExecutable(...execArgs: string[]): Promise<string[]> {
    const config = this.config();
    const binPath = config.viteBinPath;
    if (
      binPath != null &&
      (await File.isExistAsync(File.expandPath(binPath, config.root.toString())))
    ) {
      return [binPath];
    }

    let x: string[];
    switch (config.packageManager) {
      case "npm":
        x = ["npx"];
        break;
      case "pnpm":
        x = ["pnpm", "exec"];
        break;
      case "bun":
        x = ["bun", "x", "--bun"];
        break;
      case "yarn":
        x = ["yarn"];
        break;
      default:
        throw new ArgumentError(`Unknown package manager ${rbInspect(config.packageManager)}`);
    }

    return [...x, ...execArgs, "vite"];
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Runner, null, "ViteAssets::Runner"]]);
