import { HTTP } from "@blazetrails/ruby-compat/net/http";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { describe, expect, it, vi } from "vitest";
import { withInertiaConfig } from "../support/helper-module.js";
import { integrationSession } from "../test-helper.js";

describe("inertia ssr with an async on_ssr_error callback", () => {
  let finished = false;
  withInertiaConfig({
    ssrEnabled: true,
    onSsrError: async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      finished = true;
    },
  });

  it("finishes the callback before the response", async () => {
    const t = integrationSession();
    vi.spyOn(HTTP, "start").mockImplementation(() => {
      throw new Errno.ECONNREFUSED();
    });
    await t.get(t.propsPath());
    expect(finished).toBe(true);
  });
});
