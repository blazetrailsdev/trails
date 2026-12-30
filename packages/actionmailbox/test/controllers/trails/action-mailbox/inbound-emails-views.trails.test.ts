import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it } from "vitest";
import { type RouteSet } from "@blazetrails/actionpack";
import { IntegrationTest } from "@blazetrails/actionpack/testing";
import { TopLevel } from "@blazetrails/activesupport";
import { Trails } from "@blazetrails/trailties";
import "../../../test-helper.js";
import { InboundEmail } from "../../../../lib/app/models/action-mailbox/inbound-email.js";
import "../../../../lib/app/controllers/trails/conductor/action-mailbox/inbound-emails-controller.js";

const routes = TopLevel.Trails!.application!.routes() as unknown as RouteSet;
const urlHelpers = routes.urlHelpers() as unknown as Record<string, (...args: unknown[]) => string>;

async function page(path: string): Promise<string> {
  const oldTrailsEnv = Trails.env;
  const t = new IntegrationTest(expect.getState().currentTestName!);
  t.app = routes;
  try {
    Trails.env = "development";
    await t.get(path);
    expect(t.response.status).toBe(200);
    return String(await t.response.body);
  } finally {
    Trails.env = oldTrailsEnv;
  }
}

describe("the inbound email pages", () => {
  it("show the message id of each inbound email", async () => {
    const source = "Message-ID: <views-test@example.com>\nSubject: Hi\n\nHello";
    const inboundEmail = await InboundEmail.createAndExtractMessageIdBang(source);

    expect(await page(urlHelpers.trailsConductorInboundEmailsPath())).toContain(
      ">views-test@example.com</a>",
    );
    expect(await page(urlHelpers.trailsConductorInboundEmailPath(inboundEmail))).toContain(
      "<h1>views-test@example.com: ",
    );
  });

  it("fill the new form from the params", async () => {
    expect(
      await page(`${urlHelpers.newTrailsConductorInboundEmailPath()}?from=a%40example.com`),
    ).toContain('value="a@example.com"');
  });
});
