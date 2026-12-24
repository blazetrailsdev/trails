import open from "open";
import { constSet } from "@blazetrails/ruby-compat/include";
import { rbInspect, TopLevel } from "@blazetrails/ruby-compat/object";
import { env as ENV, stdout as $stdout } from "@blazetrails/ruby-compat/process-adapter";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";

class LaunchyError extends StandardError {}

class CommandNotFoundError extends LaunchyError {}

const EXIT_WAIT = 1000;

const XDG_OPEN_NO_BROWSER = 3;

/** @noRailsEquivalent PERMANENT */
export const Launchy = {
  Error: LaunchyError,

  /** @noRailsEquivalent PERMANENT */
  CommandNotFoundError,

  /** @noRailsEquivalent PERMANENT */
  async open(
    uriS: string,
    options: { dryRun?: boolean | string | null } = {},
    block?: (error: unknown) => void,
  ): Promise<void> {
    try {
      const uri = uriS.startsWith("file://") ? uriS.replaceAll(" ", "%20") : uriS;
      const dryRun = [options.dryRun, ENV.LAUNCHY_DRY_RUN];
      if (dryRun.some((arg) => arg === true || arg === "true")) {
        $stdout.write(`open ${uri}\n`);
        return;
      }

      const subprocess = await open(uri);
      const status =
        subprocess.exitCode ??
        (await new Promise<number | null>((resolve) => {
          const timer = setTimeout(resolve, EXIT_WAIT, null);
          subprocess.once("exit", (code) => {
            clearTimeout(timer);
            resolve(code);
          });
        }));
      if (status === XDG_OPEN_NO_BROWSER) {
        throw new CommandNotFoundError(`No command found to run with args '${uriS}'.`);
      }
    } catch (e) {
      let error = e;
      if ((e as { code?: string }).code === "ENOENT") {
        error = new CommandNotFoundError(`No command found to run with args '${uriS}'.`);
      } else if (!(e instanceof LaunchyError)) {
        const msg = `Failure in opening uri ${rbInspect(uriS)} with options ${rbInspect(options)}: ${(e as Error).message}`;
        error = new LaunchyError(msg, { cause: e });
      }
      if (block == null) throw error;
      block(error);
    }
  },
};

constSet(TopLevel, "Launchy", Launchy);
constSet(Launchy, "Error", LaunchyError);
constSet(Launchy, "CommandNotFoundError", CommandNotFoundError);
