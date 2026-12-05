import { b } from "@blazetrails/ruby-compat/string/b";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { slice } from "@blazetrails/ruby-compat/hash";
import { STDERR as $stderr } from "@blazetrails/ruby-compat/io";
import { IOError } from "@blazetrails/ruby-compat/io-error";
import { format } from "@blazetrails/ruby-compat/kernel-format";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { Open3 } from "@blazetrails/ruby-compat/open3";
import { Process } from "@blazetrails/ruby-compat/process";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { TimeoutError, Error } from "./mini-magick.js";
import { MiniMagick } from "./mini-magick.js";

type ShellResult = [stdout: Uint8Array, stderr: string, status: number | null];

export class Shell {
  async run(
    command: string[],
    {
      errors = MiniMagick.errors,
      warnings = MiniMagick.warnings,
      ...options
    }: {
      errors?: unknown;
      warnings?: unknown;
      stdin?: string | Uint8Array;
      timeout?: unknown;
    } = {},
  ): Promise<ShellResult> {
    const [stdout, stderr, status] = await this.execute(command, options);

    if (status !== 0) {
      if (stderr.includes("time limit exceeded")) {
        throw new TimeoutError(`\`${command.join(" ")}\` has timed out`);
      } else if (errors != null && errors !== false) {
        throw new Error(
          `\`${command.join(" ")}\` failed with status: ${rbInspect(status)} and error:\n${stderr}`,
        );
      }
    }

    if (warnings != null && warnings !== false) $stderr.print(stderr);

    return [stdout, stderr, status];
  }

  async execute(
    command: string[],
    {
      stdin = "",
      timeout = MiniMagick.timeout,
    }: { stdin?: string | Uint8Array; timeout?: unknown } = {},
  ): Promise<ShellResult> {
    try {
      const env: Record<string, string | null | undefined> =
        MiniMagick.restrictedEnv != null && MiniMagick.restrictedEnv !== false
          ? slice({ ...ENV }, "HOME", "PATH", "LANG")
          : {};
      Object.assign(env, MiniMagick.cliEnv);
      if (timeout != null && timeout !== false) env["MAGICK_TIME_LIMIT"] = String(timeout);

      const [stdout, stderr, status] = await this.log(command.join(" "), () =>
        Open3.capture3(env, ...command, {
          stdinData: stdin,
          unsetenvOthers: MiniMagick.restrictedEnv,
        }),
      );

      return [
        /** @inventedArm b — PERMANENT */
        b(stdout),
        stderr,
        status?.exitstatus() ?? null,
      ];
    } catch (error) {
      if (error instanceof Errno.ENOENT || error instanceof IOError) {
        return [new Uint8Array(), `executable not found: "${command[0]}"`, 127];
      }
      throw error;
    }
  }

  /** @internal */
  private async log<T>(command: string, block: () => Promise<T>): Promise<T> {
    const timeStart = Process.clockGettime(Process.CLOCK_MONOTONIC);
    const value = await block();
    const duration = Process.clockGettime(Process.CLOCK_MONOTONIC) - timeStart;
    MiniMagick.logger!.debug(format("[%.2fs] %s", duration, command));
    return value;
  }
}
