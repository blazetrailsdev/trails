import { describe, expect, it } from "vitest";

import { Pagy, Searcher } from "../../../lib/index.js";
import type { Arguments } from "../../../lib/index.js";
import { useTestCase } from "../../helpers/models.js";

type Chain = Arguments & Record<string, (...args: unknown[]) => Chain>;

describe("Pagy::Searcher Specs", () => {
  useTestCase();

  const searcher = Searcher;

  class MockRequest {
    constructor(
      readonly page: number,
      readonly limit: number,
    ) {}
    resolvePage(): number {
      return this.page;
    }
    resolveLimit(): number {
      return this.limit;
    }
  }

  const options = () => ({ request: new MockRequest(1, 10) });

  class MockResults {
    records(): string[] {
      return ["records_called"];
    }

    scopeWithArg(arg: unknown): unknown[] {
      return ["scope_called", arg];
    }

    scopeWithKwargs(arg: unknown, { key }: { key: unknown }, block: () => unknown): unknown[] {
      return ["kwargs_called", arg, key, block()];
    }
  }

  const results = new MockResults();
  const newArguments = (): Chain =>
    new Pagy.Search.Arguments(null, null, null, null) as unknown as Chain;
  const block = () => ["pagy_obj", results] as [never, MockResults];

  it("returns results directly when no chaining (calls is empty)", async () => {
    const args = newArguments();

    const [, res] = await searcher.wrap(args, options(), block);

    expect(res).toBe(results);
  });

  it("applies chained method to results (calls is present)", async () => {
    const args = newArguments().records();

    const [, res] = await searcher.wrap(args, options(), block);

    expect(res).toEqual(["records_called"]);
  });

  it("applies chained method with arguments to results", async () => {
    const args = newArguments().scopeWithArg(123);

    const [, res] = await searcher.wrap(args, options(), block);

    expect(res).toEqual(["scope_called", 123]);
  });

  it("applies multiple chained methods in order, with keyword arguments and block", async () => {
    let args = newArguments().records().first();

    let [, res] = await searcher.wrap(args, options(), block);

    expect(res).toBe("records_called");

    args = newArguments().scopeWithKwargs(1, { key: 2 }, () => 3);

    [, res] = await searcher.wrap(args, options(), block);

    expect(res).toEqual(["kwargs_called", 1, 2, 3]);
  });
});
