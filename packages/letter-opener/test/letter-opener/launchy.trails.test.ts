import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import npmOpen from "open";
import { env as ENV, setEnv, stdout } from "@blazetrails/ruby-compat/process-adapter";
import { CommandNotFoundError, Launchy } from "@blazetrails/letter-opener/launchy";

vi.mock("open", () => ({ default: vi.fn() }));

describe("Launchy", () => {
  const original = ENV.LAUNCHY_DRY_RUN ?? null;
  const open = vi.mocked(npmOpen);

  beforeEach(() => {
    open.mockReset();
    setEnv("LAUNCHY_DRY_RUN", null);
  });

  afterEach(() => {
    setEnv("LAUNCHY_DRY_RUN", original);
    vi.restoreAllMocks();
  });

  it("opens the uri", async () => {
    await Launchy.open("/tmp/a b/rich.html");
    expect(open).toHaveBeenCalledExactlyOnceWith("/tmp/a b/rich.html");
  });

  it("prints the command and opens nothing in a dry run", async () => {
    const write = vi.spyOn(stdout, "write").mockReturnValue(true);
    setEnv("LAUNCHY_DRY_RUN", "true");
    await Launchy.open("/tmp/rich.html");
    expect(open).not.toHaveBeenCalled();
    expect(write).toHaveBeenCalledExactlyOnceWith("open /tmp/rich.html\n");
  });

  it("raises CommandNotFoundError when there is no command to run", async () => {
    open.mockRejectedValue(Object.assign(new Error("spawn xdg-open ENOENT"), { code: "ENOENT" }));
    await expect(Launchy.open("/tmp/rich.html")).rejects.toThrow(CommandNotFoundError);
  });
});
