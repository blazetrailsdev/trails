import { describe, expect, it, vi } from "vitest";
import {
  _computeRedirectToLocation,
  _handlePathRelativeRedirect,
} from "../../../lib/action-controller/metal/redirecting.js";

describe("_computeRedirectToLocation", () => {
  const request = { protocol: "http://", hostWithPort: () => "test.host" };
  type Host = ThisParameterType<typeof _computeRedirectToLocation>;

  function compute(options: unknown): { location: string; urlFor: ReturnType<typeof vi.fn> } {
    const urlFor = vi.fn(() => "http://test.host/");
    const host = { _computeRedirectToLocation, _handlePathRelativeRedirect, urlFor };
    const location = _computeRedirectToLocation.call(host, request as never, options);
    return { location, urlFor };
  }

  it("passes a Symbol to url_for instead of joining it to the host", () => {
    const { location, urlFor } = compute(":root");
    expect(urlFor).toHaveBeenCalledWith(":root");
    expect(location).toBe("http://test.host/");
  });

  it("joins a path String to the host", () => {
    const { location, urlFor } = compute("/things");
    expect(urlFor).not.toHaveBeenCalled();
    expect(location).toBe("http://test.host/things");
  });
});
