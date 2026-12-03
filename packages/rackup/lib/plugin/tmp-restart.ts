import { SystemCallError } from "@blazetrails/ruby-compat/errno";
import { File } from "@blazetrails/ruby-compat/file";
import { rbFSleep } from "@blazetrails/ruby-compat/thread";
import { type Launcher, type LogWriter, Plugin } from "../plugin.js";

/** @noRailsEquivalent PERMANENT */
export class TmpRestart extends Plugin {
  /** @noRailsEquivalent PERMANENT */
  logWriter: LogWriter | null = null;

  /** @noRailsEquivalent PERMANENT */
  override async start(launcher: Launcher): Promise<void> {
    const path = File.join("tmp", "restart.txt");
    let orig: Date;

    try {
      if (!(await File.isExistAsync(path))) await File.writeAsync(path, "");
      orig = await File.mtimeAsync(path);
    } catch (error) {
      if (error instanceof SystemCallError) return;
      throw error;
    }

    this.logWriter = launcher.logWriter;

    this.inBackground(async () => {
      for (;;) {
        await rbFSleep(2);

        let mtime: Date;
        try {
          mtime = await File.mtimeAsync(path);
        } catch (error) {
          if (error instanceof SystemCallError) continue;
          throw error;
        }
        if (mtime > orig) {
          this.log("* Restarting...");
          await launcher.restart();
          break;
        }
      }
    });
  }

  /** @noRailsEquivalent PERMANENT */
  log(str: string): void {
    this.logWriter!.log(str);
  }
}

Plugin.create("tmp_restart", TmpRestart);
