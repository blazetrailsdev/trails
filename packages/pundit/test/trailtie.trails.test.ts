import { afterEach, expect, it, vi } from "vitest";

afterEach(() => vi.resetModules());

it.each([[undefined], [{}]])("loads when the top-level Trails is %o", async (Trails) => {
  vi.resetModules();
  const { TopLevel } = await import("@blazetrails/ruby-compat/object");
  const previous = TopLevel.Trails;
  TopLevel.Trails = Trails as typeof previous;
  try {
    const { Trailtie } = await import("../lib/trailtie.js");
    expect(Object.getPrototypeOf(Trailtie)).toBe(Object);
  } finally {
    TopLevel.Trails = previous;
  }
});
