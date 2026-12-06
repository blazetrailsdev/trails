import { afterEach, describe, expect, it, vi } from "vitest";
import { Trails } from "@blazetrails/trailties";
import { tag } from "@blazetrails/actionview";
import "../test-helper.ts";
import { ApplicationHelper } from "../../app/helpers/application-helper.ts";

const view = { tag } as unknown as ThisParameterType<typeof ApplicationHelper.sentryMetaTags>;

describe("ApplicationHelper#sentryMetaTags", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("renders nothing outside production", () => {
    vi.stubEnv("SENTRY_DSN", "https://key@o1.ingest.sentry.io/1");
    expect(ApplicationHelper.sentryMetaTags.call(view)).toBeNull();
  });

  it("hands the browser the DSN and release in production", () => {
    vi.spyOn(Trails.env, "isProduction").mockReturnValue(true);
    vi.stubEnv("SENTRY_DSN", "https://key@o1.ingest.sentry.io/1");
    vi.stubEnv("GIT_REVISION", "abc123");
    vi.stubEnv("SKIP_TELEMETRY", "");

    const html = String(ApplicationHelper.sentryMetaTags.call(view));
    expect(html).toContain(
      '<meta name="sentry-dsn" content="https://key@o1.ingest.sentry.io/1" />',
    );
    expect(html).toContain('<meta name="sentry-release" content="abc123" />');
  });

  it("renders nothing when telemetry is skipped", () => {
    vi.spyOn(Trails.env, "isProduction").mockReturnValue(true);
    vi.stubEnv("SENTRY_DSN", "https://key@o1.ingest.sentry.io/1");
    vi.stubEnv("SKIP_TELEMETRY", "1");

    expect(ApplicationHelper.sentryMetaTags.call(view)).toBeNull();
  });
});
