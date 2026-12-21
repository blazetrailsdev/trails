import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getFs, getPath, TopLevel } from "@blazetrails/ruby-compat";
import { buildOpenapi, openapiChanges } from "../../lib/plugins/openapi.js";
import { fixture, generate, routeSet } from "./openapi-fixture.js";

const tmp = getPath().join(fixture, "tmp-check");
const output = getPath().join(tmp, "openapi.json");
const client = getPath().join(fixture, "app/javascript/api.generated.ts");

describe("openapi --check", { timeout: 60_000 }, () => {
  const trails = TopLevel.Trails;
  beforeEach(() => {
    const set = routeSet();
    TopLevel.Trails = {
      application: {
        isInitialized: () => true,
        reloadRoutesUnlessLoaded: async () => true,
        routes: () => set,
      },
    } as never;
  });
  afterEach(async () => {
    TopLevel.Trails = trails;
    await getFs().rm!(tmp, { recursive: true, force: true });
    await getFs().rm!(getPath().join(fixture, "app/javascript"), { recursive: true, force: true });
  });

  it("passes when the committed copy matches", async () => {
    await buildOpenapi({ cwd: fixture, output });
    const committed = await getFs().readFile(output, "utf8");
    const result = await buildOpenapi({ cwd: fixture, output, check: true });
    expect(result.changes).toEqual([]);
    expect(await getFs().readFile(output, "utf8")).toBe(committed);
  });

  it("names the operations that changed", async () => {
    await buildOpenapi({ cwd: fixture, output });
    const committed = JSON.parse(await getFs().readFile(output, "utf8")) as {
      paths: Record<string, Record<string, unknown>>;
    };
    delete committed.paths["/posts/ids"];
    committed.paths["/posts/legacy"] = { get: { operationId: "posts#legacy", responses: {} } };
    (committed.paths["/posts"].get as { operationId: string }).operationId = "posts#list";
    await getFs().writeFile!(output, JSON.stringify(committed, null, 2) + "\n");
    const result = await buildOpenapi({ cwd: fixture, output, check: true });
    expect(result.changes).toEqual(["~ GET /posts", "- GET /posts/legacy", "+ GET /posts/ids"]);
  });

  it("fails when there is no committed copy", async () => {
    const result = await buildOpenapi({ cwd: fixture, output, check: true });
    expect(result.changes).toEqual([`+ ${output}`]);
    expect(await getFs().exists(output)).toBe(false);
  });

  it("fails when the committed client differs", async () => {
    await buildOpenapi({ cwd: fixture, output, client: true });
    expect(
      (await buildOpenapi({ cwd: fixture, output, check: true, client: true })).changes,
    ).toEqual([]);
    await getFs().writeFile!(client, "// stale\n");
    const result = await buildOpenapi({ cwd: fixture, output, check: true, client: true });
    expect(result.changes).toEqual([`~ ${client}`]);
    expect(await getFs().readFile(client, "utf8")).toBe("// stale\n");
  });

  it("orders keys deterministically", () => {
    const { document } = generate();
    const reverse = (value: unknown): unknown =>
      Array.isArray(value)
        ? value.map(reverse)
        : value !== null && typeof value === "object"
          ? Object.fromEntries(
              Object.entries(value)
                .reverse()
                .map(([key, inner]) => [key, reverse(inner)]),
            )
          : value;
    const reordered = reverse(document) as Record<string, unknown>;
    expect(JSON.stringify(reordered)).not.toBe(JSON.stringify(document));
    expect(openapiChanges(reordered, document)).toEqual([]);
  });
});
