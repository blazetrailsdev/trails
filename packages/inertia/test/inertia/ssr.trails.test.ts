import { describe, expect, it } from "vitest";
import { Configuration } from "../../lib/configuration.js";
import { SSRRenderer } from "../../lib/ssr-renderer.js";
import { SSRError } from "../../lib/errors.js";
import "../test-helper.js";

describe("InertiaRails::SSRRenderer", () => {
  it("waits for an async on_ssr_error callback, and raises what it rejects with", async () => {
    const failure = new Error("reporting failed");
    const configuration = new Configuration({
      onSsrError: async () => {
        throw failure;
      },
    });
    const renderer = new SSRRenderer(configuration, { page: {} } as never);

    await expect((async () => renderer["handleError"](new SSRError("refused")))()).rejects.toBe(
      failure,
    );
  });
});
