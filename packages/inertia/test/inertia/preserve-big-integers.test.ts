import { describe, expect, it } from "vitest";
import { integrationSession, parsedBody } from "../test-helper.js";
import { InertiaBigIntegersController } from "../dummy/app/controllers/inertia-big-integers-controller.js";

describe("Preserving big integers", () => {
  it("wraps big integers in props, flash and scroll metadata, and flags the page", async () => {
    const t = integrationSession();

    const headers = { "X-Inertia": true };
    await t.get(t.bigIntegersEnabledPath(), { headers: headers });
    const marker = { $bigint: "900719925474099988" };
    const nextCursor = "900719925474099989";
    const { props, scrollProps, ...page } = parsedBody(t);
    expect({
      ...page,
      props: { big: props.big, cached: props.cached },
      scrollProps: {
        posts: {
          currentPage: scrollProps.posts.currentPage,
          nextPage: scrollProps.posts.nextPage,
        },
      },
    }).toInclude({
      props: { big: marker, cached: { id: marker } },
      flash: { created_id: marker },
      scrollProps: { posts: { currentPage: marker, nextPage: { $bigint: nextCursor } } },
      preserveBigIntegers: true,
    });
  });

  it("decodes the markers in the test helpers", async () => {
    const t = integrationSession();

    const headers = { "X-Inertia": true };
    await t.get(t.bigIntegersEnabledPath(), { headers: headers });
    const big = InertiaBigIntegersController.BIG;
    expect(t.inertia().props.big).toEqual(big);
    expect(t.inertia().flash.created_id).toEqual(big);
  });

  it("sends plain numbers without the flag when disabled", async () => {
    const t = integrationSession();

    const headers = { "X-Inertia": true };
    await t.get(t.bigIntegersDisabledPath(), { headers: headers });
    const big = InertiaBigIntegersController.BIG;
    expect(parsedBody(t).props.big).toEqual(big);
    expect(parsedBody(t)).not.toHaveKey("preserveBigIntegers");
  });

  it("can be enabled for a single render", async () => {
    const t = integrationSession();

    const headers = { "X-Inertia": true };
    await t.get(t.bigIntegersEnabledForRenderPath(), { headers: headers });
    const marker = { $bigint: "900719925474099988" };
    expect(parsedBody(t).props.big).toEqual(marker);
  });
});
