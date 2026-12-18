import { describe, expect, it } from "vitest";
import { useIntegrationTest } from "../test-helper.ts";

describe("ServiceWorkerTest", () => {
  const t = useIntegrationTest();

  it("serves the service worker the notification bell registers", async () => {
    await t().get("/service-worker.js");

    t().assertResponse(":success");
    expect(t().response.contentType).toContain("text/javascript");
    expect(t().response.body).toContain('self.addEventListener("push"');
  });
});
