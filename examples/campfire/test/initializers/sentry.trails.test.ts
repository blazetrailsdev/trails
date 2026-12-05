import { afterEach, describe, expect, it, vi } from "vitest";
import * as Sentry from "@sentry/node";
import { Trails } from "@blazetrails/trailties";
import "../test-helper.ts";
import { SentryErrorSubscriber } from "../../config/initializers/sentry.ts";

vi.mock("@sentry/node", () => ({ captureException: vi.fn(), init: vi.fn() }));

describe("Sentry error subscriber", () => {
  afterEach(() => {
    Trails.error.unsubscribe(SentryErrorSubscriber);
    vi.clearAllMocks();
  });

  it("is not registered outside production", () => {
    expect(Sentry.init).not.toHaveBeenCalled();
  });

  it("captures an error reported to Trails.error, with its severity, source and context", () => {
    Trails.error.subscribe(SentryErrorSubscriber);
    const error = new Error("boom");

    Trails.error.report(error, {
      handled: false,
      source: "application.action_dispatch",
      context: { room: 1 },
    });

    expect(Sentry.captureException).toHaveBeenCalledWith(error, {
      level: "error",
      tags: { handled: "false", source: "application.action_dispatch" },
      contexts: { "rails.error": { room: 1 } },
    });
  });
});
