import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import npmOpen from "open";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { osAdapterConfig, registerOsAdapter, getOs } from "@blazetrails/ruby-compat/os-adapter";
import { env as ENV, setEnv, stdout } from "@blazetrails/ruby-compat/process-adapter";
import { Launchy } from "@blazetrails/letter-opener/launchy";

vi.mock("open", () => ({ default: vi.fn() }));

type Subprocess = Awaited<ReturnType<typeof npmOpen>>;

describe("Launchy", () => {
  const names = [
    "LAUNCHY_DRY_RUN",
    "PATH",
    "BROWSER",
    "XDG_CURRENT_DESKTOP",
    "DESKTOP_SESSION",
    "KDE_FULL_SESSION",
    "GNOME_DESKTOP_SESSION_ID",
  ];
  const original = names.map((name) => [name, ENV[name] ?? null] as const);
  const open = vi.mocked(npmOpen);
  const bin = File.expandPath("../../tmp/launchy/bin", import.meta.dirname);
  const originalOs = osAdapterConfig.adapter;

  const installs = (...commands: string[]) => {
    for (const command of commands) {
      File.write(File.join(bin, command), "#!/bin/sh\nexit 1\n");
      File.chmod(0o755, File.join(bin, command));
    }
  };
  const runsOn = (platform: string) => {
    registerOsAdapter("launchy-test", { ...getOs(), platform: () => platform });
    osAdapterConfig.adapter = "launchy-test";
  };
  beforeEach(() => {
    open.mockReset();
    open.mockResolvedValue({ exitCode: 0 } as Subprocess);
    for (const name of names) setEnv(name, null);
    FileUtils.rmRf(bin);
    FileUtils.mkdirP(bin);
    setEnv("PATH", bin);
    installs("xdg-open");
    runsOn("linux");
  });

  afterEach(() => {
    for (const [name, value] of original) setEnv(name, value);
    osAdapterConfig.adapter = originalOs;
    FileUtils.rmRf(File.dirname(bin));
    vi.restoreAllMocks();
  });

  it("opens a bare path", async () => {
    await Launchy.open("/tmp/rich.html");
    expect(open).toHaveBeenCalledExactlyOnceWith("/tmp/rich.html");
  });

  it("opens a path with spaces", async () => {
    await Launchy.open("/tmp/a b/rich.html");
    expect(open).toHaveBeenCalledExactlyOnceWith("/tmp/a b/rich.html");
  });

  it("opens a file URI, with its spaces escaped", async () => {
    await Launchy.open("file:///tmp/a b/rich.html");
    expect(open).toHaveBeenCalledExactlyOnceWith("file:///tmp/a%20b/rich.html");
  });

  it("prints the target and opens nothing in a dry run", async () => {
    const write = vi.spyOn(stdout, "write").mockReturnValue(true);
    setEnv("LAUNCHY_DRY_RUN", "true");
    await Launchy.open("/tmp/rich.html");
    setEnv("LAUNCHY_DRY_RUN", null);
    await Launchy.open("/tmp/plain.html", { dryRun: true });
    expect(open).not.toHaveBeenCalled();
    expect(write.mock.calls).toEqual([["open /tmp/rich.html\n"], ["open /tmp/plain.html\n"]]);
  });

  it("is a dry run when either the option or LAUNCHY_DRY_RUN is true", async () => {
    const write = vi.spyOn(stdout, "write").mockReturnValue(true);
    await Launchy.open("/tmp/rich.html", { dryRun: "true" });
    setEnv("LAUNCHY_DRY_RUN", "true");
    for (const dryRun of [null, false, "", "false"]) {
      await Launchy.open("/tmp/rich.html", { dryRun });
    }
    expect(write).toHaveBeenCalledTimes(5);
    expect(open).not.toHaveBeenCalled();
    setEnv("LAUNCHY_DRY_RUN", null);
    await Launchy.open("/tmp/rich.html", { dryRun: "false" });
    expect(open).toHaveBeenCalledOnce();
  });

  it("names its errors as launchy does", () => {
    expect(new Launchy.Error().name).toBe("Launchy::Error");
    expect(new Launchy.CommandNotFoundError().name).toBe("Launchy::CommandNotFoundError");
  });

  it("wraps a failure in Launchy::Error", async () => {
    open.mockRejectedValue(new Error("boom"));
    const error = await Launchy.open("/tmp/rich.html").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Launchy.Error);
    expect((error as Error).message).toBe(
      'Failure in opening uri "/tmp/rich.html" with options {}: boom',
    );
  });

  it("does not raise when the browser it finds exits non-zero", async () => {
    for (const exitCode of [1, 3, 4]) {
      open.mockResolvedValue({ exitCode } as Subprocess);
      await expect(Launchy.open("/tmp/rich.html")).resolves.toBeUndefined();
    }
  });

  it("yields the failure to the block and does not raise", async () => {
    FileUtils.rmRf(File.join(bin, "xdg-open"));
    const block = vi.fn();
    await Launchy.open("/tmp/rich.html", {}, block);
    expect(block).toHaveBeenCalledExactlyOnceWith(expect.any(Launchy.CommandNotFoundError));
  });

  it("does not call the block when the uri opens", async () => {
    const block = vi.fn();
    await Launchy.open("/tmp/rich.html", {}, block);
    expect(block).not.toHaveBeenCalled();
  });

  it("raises CommandNotFoundError when there is no command to run", async () => {
    open.mockRejectedValue(Object.assign(new Error("spawn open ENOENT"), { code: "ENOENT" }));
    await expect(Launchy.open("/tmp/rich.html")).rejects.toThrow(Launchy.CommandNotFoundError);
  });

  describe("when the machine has no browser", () => {
    beforeEach(() => {
      FileUtils.rmRf(File.join(bin, "xdg-open"));
    });

    const raises = async () => {
      const error = await Launchy.open(import.meta.filename).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(Launchy.CommandNotFoundError);
      expect((error as Error).message).toContain(import.meta.filename);
      expect(open).not.toHaveBeenCalled();
    };

    it("raises before launching without a desktop session", raises);

    it("raises before launching on GNOME with gio", async () => {
      setEnv("XDG_CURRENT_DESKTOP", "GNOME");
      installs("gio");
      await raises();
    });

    it("raises before launching on KDE without KDE_SESSION_VERSION", async () => {
      setEnv("XDG_CURRENT_DESKTOP", "KDE");
      await raises();
    });

    it("raises before launching when BROWSER names a missing command", async () => {
      installs("firefox");
      setEnv("BROWSER", "missing");
      await raises();
    });

    it("searches nothing on a platform outside the nix family", async () => {
      setEnv("PATH", null);
      for (const platform of ["darwin", "win32", "browser"]) {
        runsOn(platform);
        await Launchy.open("/tmp/rich.html");
      }
      expect(open).toHaveBeenCalledTimes(3);
    });
  });

  describe("finding a browser", () => {
    beforeEach(() => {
      FileUtils.rmRf(File.join(bin, "xdg-open"));
    });

    it.each([
      ["a fallback browser", {}, "lynx"],
      ["kde-open", { KDE_FULL_SESSION: "true" }, "kde-open"],
      ["gnome-open", { GNOME_DESKTOP_SESSION_ID: "this-is-deprecated" }, "gnome-open"],
      ["exo-open", { XDG_CURRENT_DESKTOP: "XFCE" }, "exo-open"],
      ["Windows from WSL", {}, "powershell.exe"],
      ["a BROWSER with arguments", { BROWSER: "custom --new-tab %s" }, "custom"],
      ["a later BROWSER entry", { BROWSER: "missing::custom" }, "custom"],
    ])("finds %s", async (_name, env, command) => {
      for (const [name, value] of Object.entries(env)) setEnv(name, value);
      await expect(Launchy.open("/tmp/rich.html")).rejects.toThrow(Launchy.CommandNotFoundError);
      installs(command);
      await Launchy.open("/tmp/rich.html");
      expect(open).toHaveBeenCalledOnce();
    });

    it("finds a BROWSER that is a path", async () => {
      installs("custom");
      setEnv("PATH", "/nonexistent");
      setEnv("BROWSER", File.join(bin, "custom"));
      await Launchy.open("/tmp/rich.html");
      expect(open).toHaveBeenCalledOnce();
    });
  });
});
