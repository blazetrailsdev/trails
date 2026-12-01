import { afterEach, describe, expect, it, vi } from "vitest";
import { BuildCommand } from "../../lib/commands/build.js";

const buildAutoload = vi.hoisted(() => vi.fn(async (_opts: object) => []));
const watchViews = vi.hoisted(() => vi.fn(async (_opts: object) => ({ close() {} })));
const typecheck = vi.hoisted(() =>
  vi.fn(async (_opts: object) => ({ diagnostics: [], exitStatus: 0, output: "" })),
);
vi.mock("@blazetrails/trails-tsc", () => ({ buildAutoload, watchViews }));
vi.mock("@blazetrails/activerecord-cli/tsc", () => ({ typecheck }));
vi.mock("@blazetrails/ruby-compat/process-adapter", async (original) => ({
  ...(await original<object>()),
  trap: vi.fn(),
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
  });

  it("skips the type check under --no-check", async () => {
    await perform({ check: false });
    expect(buildAutoload).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ views: true, types: false }),
    );
    expect(typecheck).not.toHaveBeenCalled();
  });

  it("watches the views and re-checks each change in turn under --watch", async () => {
    await perform({ check: true, watch: true });
    expect(watchViews).toHaveBeenCalledOnce();
    expect(buildAutoload).toHaveBeenCalledOnce();
    expect(typecheck).toHaveBeenCalledOnce();
    const { onRebuild } = watchViews.mock.calls[0][0] as {
      onRebuild(event: { kind: string }): void;
    };
    onRebuild({ kind: "change" });
    onRebuild({ kind: "change" });
    await vi.waitFor(() => expect(typecheck).toHaveBeenCalledTimes(3));
  });
});
