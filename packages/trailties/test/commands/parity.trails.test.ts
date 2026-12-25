import { afterEach, describe, expect, it, vi } from "vitest";
import { ParityCommand } from "../../lib/commands/parity.js";

const rbFSystem = vi.hoisted(() => vi.fn(async (): Promise<boolean | null> => true));
const exit = vi.hoisted(() => vi.fn());
const written = vi.hoisted(() => [] as string[]);
vi.mock("@blazetrails/ruby-compat/kernel-system", async (original) => ({
  ...(await original<object>()),
  rbFSystem,
}));
vi.mock("@blazetrails/ruby-compat/process-adapter", async (original) => ({
  ...(await original<object>()),
  exit,
  stderr: { write: (chunk: string) => written.push(chunk) },
}));

const perform = (...args: string[]) =>
  (Object.create(ParityCommand.prototype) as ParityCommand).perform(...args);

describe("ParityCommand", () => {
  afterEach(() => {
    vi.clearAllMocks();
    written.length = 0;
  });

  it("runs trails-parity from the app's node_modules with the arguments it is given", async () => {
    await perform("api", "--json");
    expect(rbFSystem).toHaveBeenCalledExactlyOnceWith(
      { PATH: expect.stringMatching(/node_modules\/\.bin:/) },
      "trails-parity",
      "api",
      "--json",
    );
    expect(exit).not.toHaveBeenCalled();
  });

  it("exits non-zero when the comparison fails", async () => {
    rbFSystem.mockResolvedValueOnce(false);
    await perform();
    expect(exit).toHaveBeenCalledExactlyOnceWith(1);
    expect(written).toEqual([]);
  });

  it("names the package to install when it is missing", async () => {
    rbFSystem.mockResolvedValueOnce(null);
    await perform();
    expect(written.join("")).toContain("@blazetrails/app-parity");
    expect(exit).toHaveBeenCalledExactlyOnceWith(1);
  });
});
