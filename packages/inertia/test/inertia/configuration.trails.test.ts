import { describe, expect, it } from "vitest";
import { Configuration } from "../../lib/configuration.js";

describe("Configuration#xsrfCookieRefresh", () => {
  it.each(["lazy", ":lazy"])("reads %s as the Symbol", (value) => {
    expect(new Configuration({ xsrfCookieRefresh: value }).xsrfCookieRefresh).toBe(":lazy");
  });

  it.each([
    ["sometimes", ":sometimes"],
    [5 as unknown as string, "5"],
  ])("inspects the refused value %s", (value, inspected) => {
    const config = new Configuration({ xsrfCookieRefresh: value });
    expect(() => config.xsrfCookieRefresh).toThrow(
      `Invalid xsrf_cookie_refresh: ${inspected}. Expected one of: :always, :lazy`,
    );
  });
});
