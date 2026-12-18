import { describe, it, expect } from "vitest";
import { block } from "@blazetrails/ruby-compat/hash";
import { rbFSend } from "@blazetrails/ruby-compat/object";
import {
  MiddlewareStack,
  type MiddlewareBlock,
} from "../../../lib/action-dispatch/middleware/stack.js";
import { Rack, type RackEnv, type RackResponse } from "@blazetrails/rack";
import "@blazetrails/rack-cache";

type RackApp = (env: RackEnv) => Promise<RackResponse>;

class FooMiddleware {
  private app: RackApp | { call: RackApp };
  constructor(app: RackApp | { call: RackApp }) {
    this.app = app;
  }
  async call(env: RackEnv): Promise<RackResponse> {
    return rbFSend(this.app, "call", env) as Promise<RackResponse>;
  }
}

class BarMiddleware {
  private app: RackApp | { call: RackApp };
  constructor(app: RackApp | { call: RackApp }) {
    this.app = app;
  }
  async call(env: RackEnv): Promise<RackResponse> {
    return rbFSend(this.app, "call", env) as Promise<RackResponse>;
  }
}

const builtBlocks: unknown[] = [];

class BlockMiddleware {
  private app: RackApp | { call: RackApp };
  constructor(app: RackApp | { call: RackApp }, block?: MiddlewareBlock) {
    this.app = app;
    builtBlocks.push(block);
  }
  async call(env: RackEnv): Promise<RackResponse> {
    return rbFSend(this.app, "call", env) as Promise<RackResponse>;
  }
}

describe("MiddlewareStackTest", () => {
  it("unshift and insert forward a trailing block to the middleware", () => {
    const stack = new MiddlewareStack();
    stack.use(FooMiddleware);
    const unshifted = block(() => "unshift");
    const inserted = block(() => "insert");
    stack.unshift(BlockMiddleware, unshifted);
    stack.insert(FooMiddleware, BlockMiddleware, inserted);
    expect(stack.get(0)?.block).toBe(unshifted);
    expect(stack.get(1)?.block).toBe(inserted);
    expect(stack.get(1)?.args).toEqual([]);

    builtBlocks.length = 0;
    stack.build(async () => [200, {}, []] as unknown as RackResponse);
    expect(builtBlocks).toEqual([inserted, unshifted]);
  });

  it("keeps an unmarked trailing callable positional, as Ruby keeps a Proc argument", () => {
    const stack = new MiddlewareStack();
    const proc = (): void => {};
    stack.use(BlockMiddleware, proc);
    expect(stack.last()?.args).toEqual([proc]);
    expect(stack.last()?.block).toBeUndefined();
  });

  it("delete rejects every entry whose name matches, not just the first", () => {
    const stack = new MiddlewareStack();
    stack.use(FooMiddleware);
    stack.use(BarMiddleware);
    stack.use(FooMiddleware);

    expect(stack.delete(FooMiddleware)).toBe(stack.middlewares);
    expect(stack.size).toBe(1);
    expect(stack.get(0)?.klass).toBe(BarMiddleware);
  });

  it("delete answers null when nothing was rejected", () => {
    const stack = new MiddlewareStack();
    stack.use(FooMiddleware);

    expect(stack.delete(BarMiddleware)).toBeNull();
    expect(stack.size).toBe(1);
  });

  it("delete! names the middleware it could not remove", () => {
    const stack = new MiddlewareStack();

    expect(() => stack.deleteBang(FooMiddleware)).toThrow(
      "No such middleware to remove: FooMiddleware",
    );
  });
});

describe("MiddlewareStack#delete on a class that is not a MiddlewareFactory", () => {
  class NoRackConstructor {
    constructor(_options: { required: string }) {}
  }

  it("deletes it by name", () => {
    const stack = new MiddlewareStack();
    stack.use(FooMiddleware);
    stack.use(NoRackConstructor);
    expect(stack.delete(NoRackConstructor)).not.toBeNull();
    expect(stack.size).toBe(1);
  });

  it("deleteBang raises when it is absent", () => {
    expect(() => new MiddlewareStack().deleteBang(NoRackConstructor)).toThrow(
      "No such middleware to remove",
    );
  });

  it("inspects and matches a module middleware by its name", () => {
    const stack = new MiddlewareStack();
    stack.use(Rack.Cache as never);
    expect(stack.middlewares[0].inspect()).toBe("Rack::Cache");
    stack.delete(Rack.Cache as never);
    expect(stack.middlewares).toHaveLength(0);
  });
});
