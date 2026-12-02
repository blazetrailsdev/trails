import { afterEach, describe, expect, it, vi } from "vitest";
import { OpenapiCommand } from "../../lib/commands/openapi.js";

const buildOpenapi = vi.hoisted(() =>
  vi.fn(
    async (_opts: object): Promise<{ output: string; warnings: string[]; changes?: string[] }> => ({
      output: "/app/tmp/openapi.json",
      warnings: [],
    }),
  ),
);
const exit = vi.hoisted(() => vi.fn());
const written = vi.hoisted(() => [] as string[]);
vi.mock("@blazetrails/trails-tsc", () => ({ buildOpenapi }));
vi.mock("@blazetrails/ruby-compat/process-adapter", async (original) => ({
  ...(await original<object>()),
  exit,
  stderr: { write: (chunk: string) => written.push(chunk) },
}));

function perform(options: object): { said: string[]; done: Promise<void> } {
  const command = Object.create(OpenapiCommand.prototype) as OpenapiCommand;
  const said: string[] = [];
  Object.assign(command, { options, say: (message: string) => said.push(message) });
  return { said, done: command.perform() };
}

describe("OpenapiCommand", () => {
  afterEach(() => {
    vi.clearAllMocks();
    written.length = 0;
  });

  it("writes the document through buildOpenapi", async () => {
    const { said, done } = perform({ output: "doc/api.json", client: true });
    await done;
    expect(buildOpenapi).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ output: "doc/api.json", check: false, client: true }),
    );
    expect(said).toEqual(["wrote /app/tmp/openapi.json"]);
    expect(exit).not.toHaveBeenCalled();
  });

  it("reports an up to date document under --check", async () => {
    buildOpenapi.mockResolvedValueOnce({
      output: "/app/tmp/openapi.json",
      warnings: [],
      changes: [],
    });
    const { said, done } = perform({ check: true });
    await done;
    expect(buildOpenapi).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ check: true }));
    expect(said).toEqual(["/app/tmp/openapi.json is up to date"]);
    expect(exit).not.toHaveBeenCalled();
  });

  it("exits non-zero on a --check difference", async () => {
    buildOpenapi.mockResolvedValueOnce({
      output: "/app/tmp/openapi.json",
      warnings: ["GET /posts: untyped body"],
      changes: ["+ /posts get"],
    });
    await perform({ check: true }).done;
    expect(written).toEqual([
      "GET /posts: untyped body\n",
      "/app/tmp/openapi.json differs from the generated output:\n",
      "  + /posts get\n",
    ]);
    expect(exit).toHaveBeenCalledExactlyOnceWith(1);
  });
});
