import { JSON } from "@blazetrails/ruby-compat/json";
import type {} from "@blazetrails/vitest-matchers";
import { Testing as ControllerTesting } from "@blazetrails/controller-testing";
import { IntegrationTest } from "@blazetrails/actionpack/testing";
import { Trails } from "@blazetrails/trailties";
import { afterEach, expect, onTestFinished, vi, type Assertion } from "vitest";
import type { UrlHelpers } from "./dummy/app/controllers/application-controller.js";

Trails.env = "test";
await import("./dummy/config/environment.js");
await import("../lib/rspec.js");
ControllerTesting.install();
afterEach(() => {
  vi.restoreAllMocks();
});

export const app = Trails.application!;

export type Session = IntegrationTest &
  UrlHelpers & {
    setupSubscriptions(): void;
    teardownSubscriptions(): void;
    refuteTemplate(options: string): void;
    inertia(): any;
    expectInertia(): Assertion<void, any>;
    inertiaReloadOnly(...props: string[]): Promise<unknown>;
    inertiaReloadExcept(...props: string[]): Promise<unknown>;
    inertiaLoadDeferredProps(group?: string): Promise<unknown>;
  };

export function integrationSession(): Session {
  const t = new IntegrationTest(expect.getState().currentTestName!) as Session;
  t.app = app;
  t.refuteTemplate = (options) => {
    try {
      t.assertTemplate(options);
    } catch {
      return;
    }
    throw new Error(`expected not to render template ${options}`);
  };
  t.setupSubscriptions();
  onTestFinished(() => t.teardownSubscriptions());
  return t;
}

export function parsedBody(t: IntegrationTest): any {
  return JSON.parse(t.response.body);
}
