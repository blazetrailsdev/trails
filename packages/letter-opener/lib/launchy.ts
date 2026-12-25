import open, { openApp } from "open";
import { File } from "@blazetrails/ruby-compat/file";
import { constSet } from "@blazetrails/ruby-compat/include";
import { rbInspect, TopLevel } from "@blazetrails/ruby-compat/object";
import { env as ENV, stdout as $stdout } from "@blazetrails/ruby-compat/process-adapter";
import { RbConfig } from "@blazetrails/ruby-compat/rb-config";
import { Shellwords } from "@blazetrails/ruby-compat/shellwords";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";

class LaunchyError extends StandardError {}

class CommandNotFoundError extends LaunchyError {}

const NIX = /(linux|android|bsd|aix|solaris|sunos|dragonfly)/i;

const FALLBACK_BROWSERS = [
  "firefox",
  "iceweasel",
  "seamonkey",
  "opera",
  "mozilla",
  "netscape",
  "galeon",
];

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
      let argv = ["open", uri];
      const nix = NIX.test(RbConfig.CONFIG["host_os"]);
      if (nix) {
        const findExecutable = async (bin: string) => {
          for (const path of ENV.PATH?.split(File.PATH_SEPARATOR) ?? []) {
            if (await File.isExecutableAsync(File.join(path, bin))) return true;
          }
          return false;
        };
        const browserEnv = (ENV.BROWSER ?? "")
          .split(File.PATH_SEPARATOR)
          .filter((b) => b.trim() !== "");
        const appList: string[] = [];
        if (browserEnv.length === 0) {
          const xfce = /xfce/i.test(ENV.XDG_CURRENT_DESKTOP ?? ENV.DESKTOP_SESSION ?? "");
          let browser = "xdg-open";
          if (ENV.KDE_FULL_SESSION != null && (await findExecutable("kde-open"))) {
            browser = "kde-open";
          } else if (ENV.GNOME_DESKTOP_SESSION_ID != null && (await findExecutable("gnome-open"))) {
            browser = "gnome-open";
          } else if (xfce) {
            browser = "exo-open --launch WebBrowser";
          }
          for (const b of [browser, ...FALLBACK_BROWSERS]) {
            if (await findExecutable(b.split(" ")[0])) appList.push(b);
          }
        }
        const cmd = [...browserEnv, ...appList][0];
        if (cmd == null) {
          throw new CommandNotFoundError(
            `Unable to find a browser command. No command found to run with args '${uriS}'.`,
          );
        }
        argv = Shellwords.shellwords(cmd).map((arg) => arg.replaceAll("%s", () => uri));
        if (!cmd.includes("%s")) argv.push(uri);
        argv = argv.filter((a) => a !== "");
      }

      const dryRun = [options.dryRun, ENV.LAUNCHY_DRY_RUN];
      if (dryRun.some((arg) => arg === true || arg === "true")) {
        $stdout.write(`${argv.join(" ")}\n`);
        return;
      }

      if (nix) await openApp(argv[0], { arguments: argv.slice(1) });
      else await open(uri);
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
