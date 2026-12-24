import open from "open";
import { File } from "@blazetrails/ruby-compat/file";
import { constSet } from "@blazetrails/ruby-compat/include";
import { rbInspect, TopLevel } from "@blazetrails/ruby-compat/object";
import { env as ENV, stdout as $stdout } from "@blazetrails/ruby-compat/process-adapter";
import { RbConfig } from "@blazetrails/ruby-compat/rb-config";
import { Shellwords } from "@blazetrails/ruby-compat/shellwords";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";

class LaunchyError extends StandardError {}

class CommandNotFoundError extends LaunchyError {}

const NIX = /(linux|bsd|aix|solaris|sunos|dragonfly)/i;

const FALLBACK_BROWSERS = [
  "firefox",
  "iceweasel",
  "seamonkey",
  "opera",
  "mozilla",
  "netscape",
  "galeon",
  "links",
  "lynx",
];

const WSL_BROWSER = "powershell.exe";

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

      if (NIX.test(RbConfig.CONFIG["host_os"])) {
        const browserEnv = (ENV.BROWSER ?? "")
          .split(File.PATH_SEPARATOR)
          .filter((b) => b.trim() !== "")
          .map((b) => Shellwords.shellwords(b)[0]);
        const appList: string[] = [];
        if (ENV.KDE_FULL_SESSION != null) appList.push("kde-open");
        if (ENV.GNOME_DESKTOP_SESSION_ID != null) appList.push("gnome-open");
        if (/xfce/i.test(ENV.XDG_CURRENT_DESKTOP ?? ENV.DESKTOP_SESSION ?? "")) {
          appList.push("exo-open");
        }
        appList.push("xdg-open", ...FALLBACK_BROWSERS, WSL_BROWSER);
        const possibilities = browserEnv.length > 0 ? browserEnv : appList;
        const paths = ENV.PATH?.split(File.PATH_SEPARATOR) ?? [];
        const files = possibilities.flatMap((bin) =>
          bin.includes("/") ? [bin] : paths.map((path) => File.join(path, bin)),
        );
        const executable = await Promise.all(files.map((file) => File.isExecutableAsync(file)));
        if (!executable.includes(true)) {
          throw new CommandNotFoundError(`No command found to run with args '${uriS}'.`);
        }
      }
      await open(uri);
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
