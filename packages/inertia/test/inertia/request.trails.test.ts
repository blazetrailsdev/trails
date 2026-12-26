import { describe, expect, it } from "vitest";
import { InertiaRequest } from "../../lib/extensions/request.js";
import "../test-helper.js";

describe("InertiaRails::InertiaRequest", () => {
  it("drops the trailing empty fields of Precognition-Validate-Only", () => {
    const validateOnly = (header: string | null) =>
      InertiaRequest.inertiaPrecognitiveValidateOnly.call({
        isKey: () => false,
        headers: { get: () => header },
      });

    expect(validateOnly("")).toEqual([]);
    expect(validateOnly("name,")).toEqual(["name"]);
    expect(validateOnly("name, email")).toEqual(["name", "email"]);
    expect(validateOnly(null)).toBeNull();
  });
});
