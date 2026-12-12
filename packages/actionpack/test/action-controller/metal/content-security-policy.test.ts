import { extend } from "@blazetrails/ruby-compat/include";
import { describe, it, expect, beforeEach } from "vitest";
import { Base } from "../../../lib/action-controller/base.js";
import type { ContentSecurityPolicyBlock } from "../../../lib/action-controller/metal/content-security-policy.js";
import { ContentSecurityPolicy as Policy } from "../../../lib/action-dispatch/http/content-security-policy.js";
import type { CallbackOptions } from "../../../lib/abstract-controller/callbacks.js";

type Registration = {
  callback: (controller: unknown) => void | boolean | Promise<void | boolean>;
  options?: CallbackOptions;
};

function makeHost() {
  const registered: Registration[] = [];
  class host extends Base {
    static override beforeAction(...args: unknown[]): void {
      registered.push({ callback: args[0], options: args[1] } as Registration);
    }
  }
  return { host, registered };
}

class CspController extends Base {}

function makeController(request: Record<string, unknown>): any {
  return Object.assign(new CspController(), { request });
}

describe("contentSecurityPolicy class DSL", () => {
  let host: ReturnType<typeof makeHost>["host"];
  let registered: Registration[];

  beforeEach(() => {
    ({ host, registered } = makeHost());
  });

  it("registers a before_action and yields a cloned current policy to the block", async () => {
    const existing = new Policy((p) => p.defaultSrc(":self"));
    const controller = makeController({ contentSecurityPolicy: existing });
    let yielded: Policy | undefined;
    const block: ContentSecurityPolicyBlock = function (policy) {
      yielded = policy;
      policy.scriptSrc(":self");
    };
    host.contentSecurityPolicy(true, { only: ["show"] }, block);

    expect(registered).toHaveLength(1);
    expect(registered[0].options).toEqual({ only: ["show"] });

    await registered[0].callback(controller);
    expect(yielded).toBeInstanceOf(Policy);
    expect(yielded).not.toBe(existing);
    expect(controller.request.contentSecurityPolicy).toBe(yielded);
  });

  it("waits for an async block before setting the request policy", async () => {
    const controller = makeController({ contentSecurityPolicy: null });
    host.contentSecurityPolicy(true, {}, async function (policy) {
      await new Promise((resolve) => setTimeout(resolve));
      policy.scriptSrc(":self");
    });
    await registered[0].callback(controller);
    expect(controller.request.contentSecurityPolicy.directives["script-src"]).toEqual(["'self'"]);
  });

  it("starts from a fresh policy when the request has none", async () => {
    const controller = makeController({ contentSecurityPolicy: null });
    host.contentSecurityPolicy(true, {}, function (policy) {
      policy.defaultSrc(":self");
    });
    await registered[0].callback(controller);
    expect(controller.request.contentSecurityPolicy).toBeInstanceOf(Policy);
  });

  it("nils the request CSP when disabled", async () => {
    const controller = makeController({ contentSecurityPolicy: new Policy() });
    host.contentSecurityPolicy(false, { only: ["index"] });
    await registered[0].callback(controller);
    expect(controller.request.contentSecurityPolicy).toBeNull();
  });

  it("treats a first-positional options object as enabled=true and accepts a block in arg 2 (Rails kwargs shape)", async () => {
    const controller = makeController({ contentSecurityPolicy: null });
    let blockRan = false;
    host.contentSecurityPolicy(undefined, { only: ["show"] }, function (policy) {
      blockRan = true;
      policy.defaultSrc(":self");
    });
    expect(registered[0].options).toEqual({ only: ["show"] });
    await registered[0].callback(controller);
    expect(blockRan).toBe(true);
    expect(controller.request.contentSecurityPolicy).toBeInstanceOf(Policy);
  });

  it("accepts a block-only form (no enabled, no options)", async () => {
    const controller = makeController({ contentSecurityPolicy: null });
    host.contentSecurityPolicy(undefined, undefined, function (policy) {
      policy.defaultSrc(":self");
    });
    await registered[0].callback(controller);
    expect(controller.request.contentSecurityPolicy).toBeInstanceOf(Policy);
  });
});

describe("contentSecurityPolicyReportOnly class DSL", () => {
  let host: ReturnType<typeof makeHost>["host"];
  let registered: Registration[];

  beforeEach(() => {
    ({ host, registered } = makeHost());
  });

  it("registers a before_action that sets request.contentSecurityPolicyReportOnly", async () => {
    const controller = makeController({});
    host.contentSecurityPolicyReportOnly(true, { only: ["show"] });
    expect(registered[0].options).toEqual({ only: ["show"] });
    await registered[0].callback(controller);
    expect(controller.request.contentSecurityPolicyReportOnly).toBe(true);
  });

  it("clears the report-only header when passed false", async () => {
    const controller = makeController({ contentSecurityPolicyReportOnly: true });
    host.contentSecurityPolicyReportOnly(false);
    await registered[0].callback(controller);
    expect(controller.request.contentSecurityPolicyReportOnly).toBe(false);
  });

  it("treats a first-positional options object as reportOnly=true", async () => {
    const controller = makeController({});
    host.contentSecurityPolicyReportOnly(undefined, { except: ["index"] });
    expect(registered[0].options).toEqual({ except: ["index"] });
    await registered[0].callback(controller);
    expect(controller.request.contentSecurityPolicyReportOnly).toBe(true);
  });
});

describe("private instance helpers", () => {
  it("isContentSecurityPolicy answers request.contentSecurityPolicy", () => {
    const policy = new Policy();
    expect(makeController({ contentSecurityPolicy: null }).isContentSecurityPolicy()).toBeNull();
    expect(makeController({ contentSecurityPolicy: policy }).isContentSecurityPolicy()).toBe(
      policy,
    );
  });

  it("contentSecurityPolicyNonce returns the request nonce or null", () => {
    expect(makeController({}).contentSecurityPolicyNonce()).toBeNull();
    expect(makeController({ contentSecurityPolicyNonce: "abc" }).contentSecurityPolicyNonce()).toBe(
      "abc",
    );
  });

  it("currentContentSecurityPolicy dups the request policy", () => {
    const existing = new Policy((p) => p.defaultSrc(":self"));
    const dup = makeController({ contentSecurityPolicy: existing }).currentContentSecurityPolicy();
    expect(dup).toBeInstanceOf(Policy);
    expect(dup).not.toBe(existing);
  });

  it("currentContentSecurityPolicy returns a fresh policy when none is set", () => {
    const fresh = makeController({ contentSecurityPolicy: null }).currentContentSecurityPolicy();
    expect(fresh).toBeInstanceOf(Policy);
  });
});

describe("helper_method registration on Base", () => {
  it("exposes isContentSecurityPolicy and contentSecurityPolicyNonce as view helpers", async () => {
    const cls = Base as unknown as { _helperMethods?: string[] };
    expect(cls._helperMethods).toEqual(
      expect.arrayContaining(["isContentSecurityPolicy", "contentSecurityPolicyNonce"]),
    );
  });

  it("helper proxies forward to the controller instance", async () => {
    const controller = {
      isContentSecurityPolicy: () => true,
      contentSecurityPolicyNonce: () => "abc123",
    };
    const proxy = extend({ controller } as unknown as Record<string, () => unknown>, Base._helpers);
    expect(proxy.isContentSecurityPolicy()).toBe(true);
    expect(proxy.contentSecurityPolicyNonce()).toBe("abc123");
  });
});
