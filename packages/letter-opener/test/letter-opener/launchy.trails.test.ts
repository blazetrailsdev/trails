import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import npmOpen from "open";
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

  const exited = (exitCode: number) => ({ exitCode }) as Subprocess;
  const exitsLater = (code: number) =>
    ({
      exitCode: null,
      once: (_event: string, listener: (code: number) => void) => setTimeout(listener, 5, code),
    }) as unknown as Subprocess;

  beforeEach(() => {
    open.mockReset();
    open.mockResolvedValue(exited(0));
    setEnv("LAUNCHY_DRY_RUN", null);
  });

  afterEach(() => {
    for (const [name, value] of original) setEnv(name, value);
    vi.useRealTimers();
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

  it("ignores any other exit status of the browser command", async () => {
    open.mockResolvedValue(exitsLater(1));
    await expect(Launchy.open("/tmp/rich.html")).resolves.toBeUndefined();
  });

  it("yields the failure to the block and does not raise", async () => {
    open.mockResolvedValue(exitsLater(3));
    const block = vi.fn();
    await Launchy.open("/tmp/rich.html", {}, block);
    expect(block).toHaveBeenCalledExactlyOnceWith(expect.any(Launchy.CommandNotFoundError));
  });

  it("does not call the block when the uri opens", async () => {
    const block = vi.fn();
    await Launchy.open("/tmp/rich.html", {}, block);
    expect(block).not.toHaveBeenCalled();
  });

  it("does not wait for a browser command that keeps running", async () => {
    vi.useFakeTimers();
    open.mockResolvedValue({ exitCode: null, once: vi.fn() } as unknown as Subprocess);
    const opened = Launchy.open("/tmp/rich.html");
    await vi.advanceTimersByTimeAsync(1000);
    await expect(opened).resolves.toBeUndefined();
  });

  it("raises CommandNotFoundError when there is no command to run", async () => {
    open.mockRejectedValue(Object.assign(new Error("spawn open ENOENT"), { code: "ENOENT" }));
    await expect(Launchy.open("/tmp/rich.html")).rejects.toThrow(Launchy.CommandNotFoundError);
  });

  it("names the file when the machine has no browser", async () => {
    const actual = await vi.importActual<{ default: typeof npmOpen }>("open");
    open.mockImplementation(actual.default);
    for (const name of names) setEnv(name, null);
    setEnv("PATH", "/nonexistent");
    const error = await Launchy.open(import.meta.filename).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Launchy.CommandNotFoundError);
    expect((error as Error).message).toContain(import.meta.filename);
  });
});
