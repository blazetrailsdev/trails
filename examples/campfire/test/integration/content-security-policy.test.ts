import { beforeEach, describe, expect, it } from "vitest";
import { TopLevel } from "@blazetrails/ruby-compat";
import { Trails } from "@blazetrails/trailties";
import { useIntegrationTest } from "../test-helper.ts";

const PAGE_PATH = "/";

const application = () =>
  Trails.application as unknown as {
    envConfig(): Record<string, unknown>;
    middleware: { middlewares: { klass: unknown }[] };
  };

/** What DISABLE_CONTENT_SECURITY_POLICY=true leaves at boot: no application policy. */
async function withoutPolicy(block: () => Promise<void>): Promise<void> {
  const envConfig = application().envConfig();
  const previous = envConfig["action_dispatch.content_security_policy"];
  delete envConfig["action_dispatch.content_security_policy"];
  try {
    await block();
  } finally {
    envConfig["action_dispatch.content_security_policy"] = previous;
  }
}

describe("ContentSecurityPolicyTest", () => {
  const t = useIntegrationTest();

  beforeEach(async () => {
    await t().signIn("david");
  });

  it("with the policy turned off, pages send none", async () => {
    await withoutPolicy(async () => {
      await t().get(PAGE_PATH);
      while (t().response.isRedirect) await t().followRedirectBang();

      t().assertResponse(":success");
      expect(t().response.headers.get("Content-Security-Policy") ?? null).toBeNull();
    });
  });

  it("uploaded files are guarded on their way out", () => {
    expect(application().middleware.middlewares.map((m) => m.klass)).toContain(
      (TopLevel as unknown as { UploadedScriptGuard: unknown }).UploadedScriptGuard,
    );
  });
});
