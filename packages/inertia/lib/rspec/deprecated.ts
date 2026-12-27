import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { beforeEach, expect, TestRunner, type ExpectStatic } from "vitest";
import type { Controller } from "../base-prop.js";
import { InertiaRails } from "../namespaces.js";
import { Renderer, type RendererOptions } from "../renderer.js";
import { Assertions, TestResponse } from "../testing.js";

type RenderMethod = { call(params: Record<string, unknown>): unknown };
type Extension = Parameters<ExpectStatic["extend"]>[0];

declare module "vitest" {
  interface TaskMeta {
    inertia?: boolean;
  }
}

/** @noRailsEquivalent PERMANENT */
export const configuration = {
  inertia: { skipMissingRendererWarnings: false },
};

let _inertiaRenderWrapper: TestResponse | null = null;

export interface DeprecatedHelpersHost {
  /** @internal */
  isInertiaTestsSetup(): boolean;
  /** @internal */
  warnMissingRenderer(): void;
}

export const DeprecatedHelpers = {
  inertiaWrapRender(render: RenderMethod): TestResponse {
    return (_inertiaRenderWrapper = new TestResponse().wrapRender(render));
  },

  /** @internal */
  inertiaFromDeprecatedFlag(this: DeprecatedHelpersHost): TestResponse | null {
    if (!this.isInertiaTestsSetup()) return null;

    const response = _inertiaRenderWrapper;
    if (response == null) this.warnMissingRenderer();
    return response;
  },

  /** @internal */
  isInertiaTestsSetup(): boolean {
    return TestRunner.getCurrentTest()?.meta.inertia ?? false;
  },

  /** @internal */
  warnMissingRenderer(): void {
    if (configuration.inertia.skipMissingRendererWarnings) return;

    warn(
      "WARNING: the test never created an Inertia renderer. " +
        "Maybe the code wasn't able to reach a `render inertia:` call? If this was intended, " +
        "or you don't want to see this message, " +
        "set ::RSpec.configuration.inertia[:skip_missing_renderer_warnings] = true",
    );
  },
};

export const DeprecatedMatchers = {
  installBang(): void {
    const matchers: Extension = {
      includeProps(inertia: TestResponse | null, expected: Record<string, unknown>) {
        InertiaRails.deprecator().warn(
          "`include_props` is deprecated and will be removed in InertiaRails 4.0, use `have_props` instead.",
        );
        const result = Assertions.validatePartialMatch(inertia, "props", expected);
        return {
          pass: result.passed,
          message: () => (this.isNot ? result.negatedMessage : result.message!),
        };
      },

      includeViewData(inertia: TestResponse | null, expected: Record<string, unknown>) {
        InertiaRails.deprecator().warn(
          "`include_view_data` is deprecated and will be removed in InertiaRails 4.0, use `have_view_data` instead.",
        );
        const result = Assertions.validatePartialMatch(inertia, "viewData", expected);
        return {
          pass: result.passed,
          message: () => (this.isNot ? result.negatedMessage : result.message!),
        };
      },
    };
    expect.extend(matchers);
  },
};

export const DeprecatedConfiguration = {
  installBang(): void {
    beforeEach(({ task }) => {
      _inertiaRenderWrapper = null;
      if (!task.meta.inertia) return;

      InertiaRails.deprecator().warn(
        "The `inertia: true` metadata flag is deprecated and will be removed in InertiaRails 4.0. " +
          "Inertia test helpers are now auto-enabled. Simply remove the flag.",
      );
      const newRenderer = Object.getOwnPropertyDescriptor(Renderer, "new")!;
      const original = Renderer.new;
      Object.defineProperty(Renderer, "new", {
        configurable: true,
        writable: true,
        value(
          component: unknown,
          controller: Controller,
          request: Controller["request"],
          response: Controller["response"],
          render: RenderMethod,
          namedArgs?: RendererOptions,
        ) {
          return original.call(
            Renderer,
            component,
            controller,
            request,
            response,
            DeprecatedHelpers.inertiaWrapRender(render),
            namedArgs ?? {},
          );
        },
      });
      return () => Object.defineProperty(Renderer, "new", newRenderer);
    });
  },
};
