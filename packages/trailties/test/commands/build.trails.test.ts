import { afterEach, describe, expect, it, vi } from "vitest";
import { BuildCommand } from "../../lib/commands/build.js";

const buildAutoload = vi.hoisted(() => vi.fn(async (_opts: object) => []));
const buildViews = vi.hoisted(() => vi.fn(async (_opts: object) => ({})));
const watchViews = vi.hoisted(() => vi.fn(async (_opts: object) => ({ close() {} })));
const typecheck = vi.hoisted(() =>
  vi.fn(async (_opts: object) => ({ diagnostics: [], exitStatus: 0, output: "" })),
);
vi.mock("@blazetrails/trails-tsc", () => ({ buildAutoload, buildViews, watchViews }));
vi.mock("@blazetrails/activerecord-cli/tsc", () => ({ typecheck }));

function perform(options: object): Promise<void> {
  const command = Object.create(BuildCommand.prototype) as BuildCommand;
  Object.assign(command, { options });
  return command.perform();
}

describe("BuildCommand", () => {
  afterEach(() => vi.clearAllMocks());

  it("builds the views once, writes the manifests, then type-checks", async () => {
    await perform({ check: true });
    expect(buildViews).toHaveBeenCalledOnce();
    expect(buildAutoload).toHaveBeenCalledExactlyOnceWith(
      expect.not.objectContaining({ views: true }),
    );
    expect(typecheck).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ noEmit: true }));
    const [views, autoload, check] = [buildViews, buildAutoload, typecheck].map(
      (fn) => fn.mock.invocationCallOrder[0],
    );
    expect(views).toBeLessThan(autoload);
    expect(autoload).toBeLessThan(check);
    expect(watchViews).not.toHaveBeenCalled();
  });

  it("skips the type check under --no-check", async () => {
    await perform({ check: false });
    expect(buildViews).toHaveBeenCalledOnce();
    expect(buildAutoload).toHaveBeenCalledOnce();
    expect(typecheck).not.toHaveBeenCalled();
  });

  it("watches the views and re-checks on change under --watch", async () => {
    await perform({ check: true, watch: true });
    expect(watchViews).toHaveBeenCalledOnce();
    expect(buildViews).not.toHaveBeenCalled();
    expect(buildAutoload).toHaveBeenCalledOnce();
    expect(typecheck).toHaveBeenCalledOnce();
    const { onRebuild } = watchViews.mock.calls[0][0] as {
      onRebuild(event: { kind: string }): void;
    };
    onRebuild({ kind: "change" });
    await vi.waitFor(() => expect(typecheck).toHaveBeenCalledTimes(2));
  });
});
