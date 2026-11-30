import { afterEach, describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { Dir, rbFSleep } from "@blazetrails/ruby-compat";
import { Events, LogWriter, Plugins, type Launcher } from "../../lib/plugin.js";
import { TmpRestart } from "../../lib/plugin/tmp-restart.js";

describe("TmpRestart", () => {
  const cwd = Dir.pwd();
  afterEach(() => Dir.chdir(cwd));

  it("does a rolling restart when tmp/restart.txt is touched", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "tmp-restart-"));
    fs.mkdirSync(path.join(root, "tmp"));
    Dir.chdir(root);
    let restarts = 0;
    const launcher: Launcher = {
      options: {},
      events: new Events(),
      logWriter: new LogWriter(),
      phasedRestart: async () => {
        restarts += 1;
      },
    };

    await new TmpRestart().start(launcher);
    expect(fs.existsSync(path.join(root, "tmp/restart.txt"))).toBe(true);
    const [thread] = Plugins.fireBackground();
    try {
      await rbFSleep(2.5);
      expect(restarts).toBe(0);

      const later = new Date(Date.now() + 10_000);
      fs.utimesSync(path.join(root, "tmp/restart.txt"), later, later);
      for (let i = 0; i < 40 && restarts === 0; i++) await rbFSleep(0.1);
      expect(restarts).toBe(1);
    } finally {
      thread.kill();
    }
  }, 15000);
});
