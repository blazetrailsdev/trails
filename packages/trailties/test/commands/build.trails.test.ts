import { afterEach, describe, expect, it, vi } from "vitest";
import { BuildCommand } from "../../lib/commands/build.js";

const buildAutoload = vi.hoisted(() => vi.fn(async (_opts: object) => []));
const watchViews = vi.hoisted(() => vi.fn(async (_opts: object) => ({ close() {} })));
const typecheck = vi.hoisted(() =>
  vi.fn(async (_opts: object) => ({ diagnostics: [], exitStatus: 0, output: "" })),
);
const watchAutoload = vi.hoisted(() =>
  vi.fn(async (_onError?: unknown) => ({ close: async () => {} })),
);
const closeSources = vi.hoisted(() => vi.fn(async () => {}));
const watchSources = vi.hoisted(() => vi.fn(async () => ({ close: closeSources })));
vi.mock("@blazetrails/trails-tsc", () => ({
  buildAutoload,
  watchAutoload,
  watchSources,
  watchViews,
}));
vi.mock("@blazetrails/activerecord-cli/tsc", () => ({ typecheck }));
const invoke = vi.hoisted(() => vi.fn(async (_namespace: string, _args: string[]) => {}));
const exit = vi.hoisted(() => vi.fn());
const trap = vi.hoisted(() => vi.fn((_signal: string, _handler: () => void) => {}));
vi.mock("../../lib/command.js", async (original) => ({ ...(await original<object>()), invoke }));
vi.mock("@blazetrails/ruby-compat/process-adapter", async (original) => ({
  ...(await original<object>()),
  trap,
  exit,
}));

function perform(options: object): Promise<void> {
  const command = Object.create(BuildCommand.prototype) as BuildCommand;
  Object.assign(command, { options });
  return command.perform();
}

describe("BuildCommand", () => {
  afterEach(() => vi.clearAllMocks());

  it("builds every view path once with its types, writes the manifests, then type-checks", async () => {
    await perform({ check: true });
    expect(buildAutoload).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ views: true, types: true }),
    );
    expect(typecheck).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ configPath: expect.stringMatching(/tsconfig\.json$/u) }),
    );
    expect(buildAutoload.mock.invocationCallOrder[0]).toBeLessThan(
      typecheck.mock.invocationCallOrder[0],
    );
    expect(watchViews).not.toHaveBeenCalled();
    expect(watchAutoload).not.toHaveBeenCalled();
  });

  it("skips the type check under --no-check", async () => {
    await perform({ check: false });
    expect(buildAutoload).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ views: true, types: false }),
    );
    expect(typecheck).not.toHaveBeenCalled();
  });

  it("writes the OpenAPI document after a successful check under --openapi", async () => {
    await perform({ check: true, openapi: "write" });
    expect(invoke).toHaveBeenCalledExactlyOnceWith("openapi", []);
    expect(typecheck.mock.invocationCallOrder[0]).toBeLessThan(invoke.mock.invocationCallOrder[0]);
    invoke.mockClear();
    await perform({ check: true, openapi: "check" });
    expect(invoke).toHaveBeenCalledExactlyOnceWith("openapi", ["--check"]);
    invoke.mockClear();
    await perform({ check: true });
    expect(invoke).not.toHaveBeenCalled();
  });

  it("exits on a failing check before the OpenAPI step", async () => {
    typecheck.mockResolvedValueOnce({ diagnostics: [], exitStatus: 1, output: "" });
    exit.mockImplementationOnce(() => {
      throw new Error("exit");
    });
    await expect(perform({ check: true, openapi: "write" })).rejects.toThrow("exit");
    expect(exit).toHaveBeenCalledExactlyOnceWith(1);
    expect(invoke).not.toHaveBeenCalled();
  });

  it("parses a bare --openapi before another flag as write, and rejects an unknown value", async () => {
    await BuildCommand.perform("build", ["--openapi", "--no-check"], {});
    expect(buildAutoload).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ views: true, types: false }),
    );
    expect(typecheck).not.toHaveBeenCalled();
    expect(invoke).toHaveBeenCalledExactlyOnceWith("openapi", []);
    vi.clearAllMocks();
    await BuildCommand.perform("build", ["--openapi=check"], {});
    expect(invoke).toHaveBeenCalledExactlyOnceWith("openapi", ["--check"]);
    vi.clearAllMocks();
    await BuildCommand.perform("build", ["--openapi=chek"], {}).catch(() => {});
    expect(buildAutoload).not.toHaveBeenCalled();
    expect(invoke).not.toHaveBeenCalled();
  });

  it("watches the views and re-checks each change in turn under --watch", async () => {
    let returned = false;
    const performing = perform({ check: true, watch: true }).then(() => (returned = true));
    await vi.waitFor(() => expect(typecheck).toHaveBeenCalledOnce());
    expect(watchViews).toHaveBeenCalledOnce();
    expect(buildAutoload).toHaveBeenCalledOnce();
    expect(watchAutoload).toHaveBeenCalledOnce();
    expect(watchSources.mock.invocationCallOrder[0]).toBeLessThan(
      watchViews.mock.invocationCallOrder[0],
    );
    expect(closeSources).toHaveBeenCalledOnce();
    expect(buildAutoload.mock.invocationCallOrder[0]).toBeLessThan(
      watchAutoload.mock.invocationCallOrder[0],
    );
    expect(typecheck).toHaveBeenCalledOnce();
    const { onRebuild } = watchViews.mock.calls[0][0] as {
      onRebuild(event: { kind: string }): void;
    };
    onRebuild({ kind: "change" });
    onRebuild({ kind: "change" });
    await vi.waitFor(() => expect(typecheck).toHaveBeenCalledTimes(3));

    expect(returned).toBe(false);
    trap.mock.calls[0][1]();
    await performing;
  });
});
