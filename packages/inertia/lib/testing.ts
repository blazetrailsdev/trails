import "./constants.testing.generated.js";
import {
  ActiveSupportJSON,
  extractOptionsBang,
  isPresent,
  mattrAccessor,
  prepend,
  threadMattrAccessor,
} from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbInspect, rbObjAsString, rbObjClassname, rtest } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { BigIntegers } from "./big-integers.js";
import type { BaseProp, Controller } from "./base-prop.js";
import { InertiaRails } from "./namespaces.js";
import { PropsResolver } from "./props-resolver.js";
import { Renderer, type RendererOptions } from "./renderer.js";

type Hash = Record<string, unknown>;
type RenderMethod = { call(params: Hash): unknown };

export type Field =
  | "viewData"
  | "props"
  | "component"
  | "flash"
  | "deferredProps"
  | "scrollProps"
  | "onceProps"
  | "liveProps";

/** @noRailsEquivalent PERMANENT */
export interface Result {
  passed: boolean;
  message?: string;
  negatedMessage: string;
}

export class TestResponse {
  viewData!: Hash;
  props!: Hash;
  component!: string;
  flash!: Hash;
  deferredProps!: Record<string, string[]>;
  scrollProps!: Hash;
  onceProps!: Hash;
  liveProps!: Hash;
  /** @internal */
  private _renderMethod: RenderMethod | null = null;

  call(params: Hash): unknown {
    this.assignLocals(params);
    return this._renderMethod?.call(params);
  }

  wrapRender(renderMethod: RenderMethod): this {
    this._renderMethod = renderMethod;
    return this;
  }

  /**
   * @internal
   * @missingRailsCall to_json — PERMANENT
   */
  protected assignLocals(params: Hash): void {
    let page: Hash;
    if (isPresent(params.locals)) {
      const { page: localPage, ...viewData } = params.locals as Hash;
      this.viewData = viewData;
      page = JSON.parse(ActiveSupportJSON.encode(localPage ?? {})) as Hash;
    } else {
      this.viewData = {};
      page = JSON.parse(params.json as string) as Hash;
    }

    if (page.preserveBigIntegers === true) page = this.decodeBigIntegers(page) as Hash;
    this.props = (page.props ?? {}) as Hash;
    this.component = page.component as string;
    this.flash = (page.flash ?? {}) as Hash;
    this.deferredProps = (page.deferredProps ?? {}) as Record<string, string[]>;
    this.scrollProps = (page.scrollProps ?? {}) as Hash;
    this.onceProps = (page.onceProps ?? {}) as Hash;
    this.liveProps = (page.liveProps ?? {}) as Hash;
  }

  /** @internal */
  private decodeBigIntegers(value: unknown): unknown {
    if (Array.isArray(value)) {
      return value.map((nested) => this.decodeBigIntegers(nested));
    } else if (value !== null && typeof value === "object") {
      const digits = (value as Hash)[BigIntegers.MARKER];
      return typeof digits === "string"
        ? kernelInteger(digits, 10)
        : Object.fromEntries(
            Object.entries(value).map(([key, nested]) => [key, this.decodeBigIntegers(nested)]),
          );
    } else {
      return value;
    }
  }
}

export const RendererTestingPatch = {
  new(
    this: unknown,
    component: unknown,
    controller: Controller,
    request: Controller["request"],
    response: Controller["response"],
    render: RenderMethod,
    options: RendererOptions = {},
  ): Promise<Renderer> {
    const wrapped = new TestResponse().wrapRender(render);
    Testing.currentResponse = wrapped;
    return rbCallSuper(
      this as object,
      RendererTestingPatch.new,
      component,
      controller,
      request,
      response,
      wrapped,
      options,
    ) as Promise<Renderer>;
  },
};

export const PropsResolverOptionalInTests = {
  /** @internal */
  isWaitsForPartialReload(this: object, prop: BaseProp): boolean {
    return (
      !Testing.evaluateOptionalProps &&
      (rbCallSuper(this, PropsResolverOptionalInTests.isWaitsForPartialReload, prop) as boolean)
    );
  },
};

/** @missingRailsCall deep_symbolize_keys — PERMANENT */
export const Assertions = {
  validateWithBlock<F extends Field>(
    inertia: TestResponse | null,
    field: F,
    block: { call(actual: TestResponse[F] | undefined): unknown }["call"],
  ): Result {
    const actual = inertia?.[field];
    const negated = `expected ${field} block to return false`;

    if (rtest(block(actual))) {
      return { passed: true, negatedMessage: negated };
    } else {
      return {
        passed: false,
        message: `${field} block validation failed`,
        negatedMessage: negated,
      };
    }
  },

  validatePartialMatch(inertia: TestResponse | null, field: Field, expected: Hash): Result {
    const actual = inertia?.[field] as Hash | undefined;
    const negated = `expected ${field} not to include ${rbInspect(expected)}`;

    if (actual == null) {
      return {
        passed: false,
        message: `expected ${field} to be present`,
        negatedMessage: negated,
      };
    }

    if (Object.entries(expected).every(([k, v]) => rbEqual(actual[k] ?? null, v ?? null))) {
      return { passed: true, negatedMessage: negated };
    } else {
      return {
        passed: false,
        message: `expected ${field} to include ${rbInspect(expected)}\ngot: ${rbInspect(actual)}`,
        negatedMessage: negated,
      };
    }
  },

  validateExactMatch(inertia: TestResponse | null, field: Field, expected: Hash): Result {
    const actual = inertia?.[field];
    const negated = `expected ${field} not to equal ${rbInspect(expected)}`;

    if (rbEqual(actual ?? {}, expected)) {
      return { passed: true, negatedMessage: negated };
    } else {
      return {
        passed: false,
        message: `expected ${field} to equal ${rbInspect(expected)}, got ${actual ? rbObjAsString(actual) : "nothing"}`,
        negatedMessage: negated,
      };
    }
  },

  validateKeyAbsent(inertia: TestResponse | null, field: Field, key: string): Result {
    const actual = (inertia?.[field] ?? {}) as Hash;
    const negated = `expected ${field} to have key ${rbInspect(key)}`;

    if (Object.hasOwn(actual, key)) {
      return {
        passed: false,
        message: `expected ${field} not to have key ${rbInspect(key)}`,
        negatedMessage: negated,
      };
    } else {
      return { passed: true, negatedMessage: negated };
    }
  },

  validateComponent(inertia: TestResponse | null, expected: string): Result {
    const actual = inertia?.component;
    const negated = `expected component not to be ${rbInspect(expected)}`;

    if (actual === expected) {
      return { passed: true, negatedMessage: negated };
    } else {
      return {
        passed: false,
        message: `expected component to be ${rbInspect(expected)}, got ${actual == null ? "nothing" : rbInspect(actual)}`,
        negatedMessage: negated,
      };
    }
  },

  validateInertiaResponse(inertia: unknown): Result {
    const negated = "expected response not to be an Inertia response";

    if (!(inertia == null || inertia instanceof TestResponse)) {
      return {
        passed: false,
        message:
          `expected \`inertia\` helper, got ${rbObjClassname(inertia)}. ` +
          "Use the `inertia` helper instead of passing the response directly.",
        negatedMessage: negated,
      };
    }

    if (isPresent(inertia?.component)) {
      return { passed: true, negatedMessage: negated };
    } else {
      return { passed: false, message: "expected an Inertia response", negatedMessage: negated };
    }
  },

  validateDeferredProps(
    inertia: TestResponse | null,
    ...args: (string | { group?: string | null })[]
  ): Result {
    let { group = null } = extractOptionsBang(args) as { group?: string | null };
    const expectedKeys = args as string[];
    const actual = inertia?.deferredProps ?? {};

    if (expectedKeys.length === 0) {
      const negated = "expected no deferred props to be present";
      if (isPresent(actual)) return { passed: true, negatedMessage: negated };

      return {
        passed: false,
        message: "expected deferred props to be present",
        negatedMessage: negated,
      };
    }

    group ??= "default";
    const expectedSorted = [...expectedKeys].sort();
    const actualKeys = actual[group] ?? [];
    const actualSorted = [...actualKeys].sort();
    const negated = `expected ${rbInspect(expectedKeys)} not to be deferred in group ${rbInspect(group)}`;

    const missing = expectedSorted.filter((key) => !actualSorted.includes(key));
    if (missing.length === 0) {
      return { passed: true, negatedMessage: negated };
    } else {
      return {
        passed: false,
        message:
          `expected ${rbInspect(missing)} to be deferred in group ${rbInspect(group)}, ` +
          `but group has ${rbInspect(actualKeys)}`,
        negatedMessage: negated,
      };
    }
  },
};

export interface HelpersHost {
  inertia(): TestResponse | null;
  inertiaReloadOnly(...props: string[]): Promise<unknown>;
  /** @internal */
  validateInertiaHelperTypeBang(response: unknown): void;
  get(path: string, args?: { headers?: Record<string, string> }): Promise<unknown>;
  readonly request: { fullpath: string };
}

export const Helpers = {
  inertia(this: HelpersHost): TestResponse | null {
    const response = Testing.currentResponse;
    this.validateInertiaHelperTypeBang(response);
    return response;
  },

  async inertiaReloadOnly(this: HelpersHost, ...props: string[]): Promise<unknown> {
    const partialHeaders = {
      "X-Inertia": "true",
      "X-Inertia-Partial-Data": props.join(","),
      "X-Inertia-Partial-Component": this.inertia()!.component,
    };
    return this.get(this.request.fullpath, { headers: partialHeaders });
  },

  async inertiaReloadExcept(this: HelpersHost, ...props: string[]): Promise<unknown> {
    const partialHeaders = {
      "X-Inertia": "true",
      "X-Inertia-Partial-Except": props.join(","),
      "X-Inertia-Partial-Component": this.inertia()!.component,
    };
    return this.get(this.request.fullpath, { headers: partialHeaders });
  },

  async inertiaLoadDeferredProps(this: HelpersHost, group: string | null = null): Promise<unknown> {
    const deferred = this.inertia()?.deferredProps ?? {};
    const keys = group != null ? (deferred[group] ?? []) : Object.values(deferred).flat();
    if (keys.length === 0) return null;

    return this.inertiaReloadOnly(...keys);
  },

  /** @internal */
  validateInertiaHelperTypeBang(response: unknown): void {
    if (response == null || response instanceof TestResponse) return;

    throw new ArgumentError(
      `Inertia test helpers expect \`inertia\` to return TestResponse, got ${rbObjClassname(response)}. ` +
        "Ensure you are using the inertia test helpers correctly.",
    );
  },
};

export const Testing = {
  RendererTestingPatch,
  PropsResolverOptionalInTests,
  TestResponse,
  Assertions,
  Helpers,

  /** @missingRailsArgs prepend — PERMANENT */
  installBang(): void {
    if (this._installed) return;

    prepend({ prototype: Renderer }, RendererTestingPatch);
    prepend(PropsResolver, PropsResolverOptionalInTests);
    this._installed = true;
  },
} as {
  currentResponse: TestResponse | null;
  evaluateOptionalProps: boolean;
  /** @internal */
  _installed?: boolean;
  RendererTestingPatch: typeof RendererTestingPatch;
  PropsResolverOptionalInTests: typeof PropsResolverOptionalInTests;
  TestResponse: typeof TestResponse;
  Assertions: typeof Assertions;
  Helpers: typeof Helpers;
  installBang(): void;
};
threadMattrAccessor.call(Testing, "currentResponse");
mattrAccessor.call(Testing, "evaluateOptionalProps", { default: false });
InertiaRails.Testing = Testing;
