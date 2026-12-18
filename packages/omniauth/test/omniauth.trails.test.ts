import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it } from "vitest";
import { OmniAuth } from "../lib/omniauth.js";

describe("OmniAuth", () => {
  it("has a version", () => {
    expect(OmniAuth.VERSION).toBe("2.4.2");
  });

  it("seeds the configuration from its defaults", () => {
    const config = OmniAuth.config();
    expect(config.pathPrefix).toBe("/auth");
    expect(config.allowedRequestMethods).toEqual(["post"]);
    expect(config.onFailure()).toBe(OmniAuth.FailureEndpoint);
    expect(config.requestValidationPhase()).toBe(OmniAuth.AuthenticityTokenProtection);
    expect(config.formCss).toBe(OmniAuth.Form.DEFAULT_CSS);
  });

  it("rejects a max_remembered_sign_ins below 1", () => {
    expect(() => {
      OmniAuth.config().maxRememberedSignIns = 0;
    }).toThrow("max_remembered_sign_ins must be an Integer of at least 1");
  });

  it("redirects to the failure path", () => {
    const [status, headers] = OmniAuth.FailureEndpoint.call({
      "omniauth.error.type": "invalid_credentials",
      "omniauth.origin": "/a b",
    });
    expect(status).toBe(302);
    expect(headers["location"]).toBe("/auth/failure?message=invalid_credentials&origin=%2Fa+b");
  });

  it("builds a form", () => {
    const html = OmniAuth.Form.build(
      { title: "T" },
      function (this: InstanceType<typeof OmniAuth.Form>) {
        this.textField("Name", "name");
      },
    ).toHtml();
    expect(html).toContain("<title>T</title>");
    expect(html).toContain("<input type='text' id='name' name='name'/>");
    expect(html).toContain("<button type='submit'>Connect</button>");
  });
});
