import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import npmOpen, { openApp as npmOpenApp } from "open";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { osAdapterConfig, registerOsAdapter, getOs } from "@blazetrails/ruby-compat/os-adapter";
import { env as ENV, setEnv, stdout } from "@blazetrails/ruby-compat/process-adapter";
import { Launchy } from "@blazetrails/letter-opener/launchy";

vi.mock("open", () => ({ default: vi.fn(), openApp: vi.fn() }));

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
  const openApp = vi.mocked(npmOpenApp);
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
    for (const mock of [open, openApp]) {
      mock.mockReset();
      mock.mockResolvedValue({ exitCode: 0 } as Subprocess);
    }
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
    expect(openApp).toHaveBeenCalledExactlyOnceWith("xdg-open", { arguments: ["/tmp/rich.html"] });
  });

  it("opens a path with spaces", async () => {
    await Launchy.open("/tmp/a b/rich.html");
    expect(openApp).toHaveBeenCalledExactlyOnceWith("xdg-open", {
      arguments: ["/tmp/a b/rich.html"],
    });
  });

  it("opens a file URI, with its spaces escaped", async () => {
    await Launchy.open("file:///tmp/a b/rich.html");
    expect(openApp).toHaveBeenCalledExactlyOnceWith("xdg-open", {
      arguments: ["file:///tmp/a%20b/rich.html"],
    });
  });

  it("prints the target and opens nothing in a dry run", async () => {
    const write = vi.spyOn(stdout, "write").mockReturnValue(true);
    setEnv("LAUNCHY_DRY_RUN", "true");
    await Launchy.open("/tmp/rich.html");
    setEnv("LAUNCHY_DRY_RUN", null);
    await Launchy.open("/tmp/plain.html", { dryRun: true });
    expect(openApp).not.toHaveBeenCalled();
    expect(write.mock.calls).toEqual([
      ["xdg-open /tmp/rich.html\n"],
      ["xdg-open /tmp/plain.html\n"],
    ]);
  });

  it("is a dry run when either the option or LAUNCHY_DRY_RUN is true", async () => {
    const write = vi.spyOn(stdout, "write").mockReturnValue(true);
    await Launchy.open("/tmp/rich.html", { dryRun: "true" });
    setEnv("LAUNCHY_DRY_RUN", "true");
    for (const dryRun of [null, false, "", "false"]) {
      await Launchy.open("/tmp/rich.html", { dryRun });
    }
    expect(write).toHaveBeenCalledTimes(5);
    expect(openApp).not.toHaveBeenCalled();
    setEnv("LAUNCHY_DRY_RUN", null);
    await Launchy.open("/tmp/rich.html", { dryRun: "false" });
    expect(openApp).toHaveBeenCalledOnce();
  });

  it("names its errors as launchy does", () => {
    expect(new Launchy.Error().name).toBe("Launchy::Error");
    expect(new Launchy.CommandNotFoundError().name).toBe("Launchy::CommandNotFoundError");
  });

  it("wraps a failure in Launchy::Error", async () => {
    openApp.mockRejectedValue(new Error("boom"));
    const error = await Launchy.open("/tmp/rich.html").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Launchy.Error);
    expect((error as Error).message).toBe(
      'Failure in opening uri "/tmp/rich.html" with options {}: boom',
    );
  });

  it("does not raise when the browser it finds exits non-zero", async () => {
    for (const exitCode of [1, 3, 4]) {
      openApp.mockResolvedValue({ exitCode } as Subprocess);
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
    openApp.mockRejectedValue(Object.assign(new Error("spawn open ENOENT"), { code: "ENOENT" }));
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
      expect(openApp).not.toHaveBeenCalled();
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

    it("raises on Android, whose host_os is linux-android in Ruby", async () => {
      runsOn("android");
      await raises();
    });

    it("raises before a dry run", async () => {
      setEnv("LAUNCHY_DRY_RUN", "true");
      await raises();
    });

    it("raises when the only browsers need a terminal", async () => {
      installs("links", "lynx");
      await raises();
    });

    it("searches nothing on a platform outside the nix family", async () => {
      setEnv("PATH", null);
      for (const platform of ["darwin", "win32", "browser"]) {
        runsOn(platform);
        await Launchy.open("/tmp/rich.html");
      }
      expect(open.mock.calls).toEqual(Array(3).fill(["/tmp/rich.html"]));
      expect(openApp).not.toHaveBeenCalled();
    });
  });

  describe("launching the browser it finds", () => {
    const uri = "/tmp/a b/rich.html";
    const kde = { KDE_FULL_SESSION: "true" };
    const gnome = { GNOME_DESKTOP_SESSION_ID: "this-is-deprecated" };
    const xfce = { XDG_CURRENT_DESKTOP: "XFCE" };

    it.each([
      ["KDE", kde, ["kde-open", "xdg-open"], ["kde-open", uri]],
      ["KDE without kde-open", kde, ["xdg-open"], ["xdg-open", uri]],
      ["GNOME", gnome, ["gnome-open", "xdg-open"], ["gnome-open", uri]],
      ["Xfce", xfce, ["exo-open", "xdg-open"], ["exo-open", "--launch", "WebBrowser", uri]],
      ["Xfce without exo-open", xfce, ["xdg-open", "opera"], ["opera", uri]],
      ["no desktop", {}, ["xdg-open", "firefox"], ["xdg-open", uri]],
      ["no opener", {}, ["galeon", "opera"], ["opera", uri]],
      ["BROWSER over the desktop", { ...kde, BROWSER: "custom" }, ["kde-open"], ["custom", uri]],
      ["the first BROWSER", { BROWSER: " :custom:other" }, [], ["custom", uri]],
      ["BROWSER arguments", { BROWSER: "custom --new 'a b'" }, [], ["custom", "--new", "a b", uri]],
      ["BROWSER without its empty words", { BROWSER: "custom \"\" ''" }, [], ["custom", uri]],
      ["BROWSER with %s", { BROWSER: "custom --url=%s -x" }, [], ["custom", `--url=${uri}`, "-x"]],
    ])("runs the command for %s", async (_name, env, commands, [command, ...args]) => {
      FileUtils.rmRf(File.join(bin, "xdg-open"));
      installs(...commands);
      for (const [name, value] of Object.entries(env)) setEnv(name, value);
      await Launchy.open(uri);
      expect(openApp).toHaveBeenCalledExactlyOnceWith(command, { arguments: args });
      expect(open).not.toHaveBeenCalled();
    });

    it("raises when BROWSER names a missing command", async () => {
      const actual = await vi.importActual<{ openApp: typeof npmOpenApp }>("open");
      openApp.mockImplementation(actual.openApp);
      setEnv("BROWSER", "missing");
      await expect(Launchy.open(uri)).rejects.toThrow(Launchy.CommandNotFoundError);
    });

    it("hands the file to the browser process", async () => {
      const actual = await vi.importActual<{ openApp: typeof npmOpenApp }>("open");
      openApp.mockImplementation(actual.openApp);
      const received = File.join(bin, "received");
      File.write(File.join(bin, "custom"), `#!/bin/sh\nprintf '%s|' "$@" > ${received}\nexit 4\n`);
      File.chmod(0o755, File.join(bin, "custom"));
      setEnv("BROWSER", "custom --new");
      await Launchy.open(uri);
      await vi.waitFor(() => expect(File.read(received)).toBe(`--new|${uri}|`));
    });
  });
});
