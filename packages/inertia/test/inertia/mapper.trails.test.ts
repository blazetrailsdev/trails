import { describe, expect, it } from "vitest";
import { extractRoutes } from "../../lib/extensions/mapper.js";
import "../test-helper.js";

describe("InertiaRails::InertiaMapper", () => {
  it("leaves route options beside the first route alone", () => {
    const options: Record<string, unknown> = {
      about: "About",
      contact: "Contact",
      subdomain: "www",
      host: "example.com",
      port: "3000",
      trailingSlash: true,
      id: /\d+/,
      as: "about_us",
    };

    expect(extractRoutes.call({} as never, [], options)).toEqual([
      ["about", "About"],
      ["contact", "Contact"],
    ]);
    expect(Object.keys(options)).toEqual([
      "subdomain",
      "host",
      "port",
      "trailingSlash",
      "id",
      "as",
    ]);
  });
});
