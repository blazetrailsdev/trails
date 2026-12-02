import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat";
import { PartialRenderer } from "../../lib/renderer/partial-renderer.js";
import { ObjectRenderer } from "../../lib/renderer/object-renderer.js";
import { CollectionRenderer, PartialIteration } from "../../lib/renderer/collection-renderer.js";
import { LookupContext } from "../../lib/lookup-context.js";
import { MissingTemplate } from "../../lib/template/error.js";
import type { RenderableTemplate, ViewContext } from "../../lib/renderer/abstract-renderer.js";

function makeFakeTemplate(body = "body"): RenderableTemplate {
  return {
    identifier: "fake",
    format: "html",
    render: vi.fn().mockReturnValue(body),
  };
}

const ctx = { viewRenderer: { cacheHits: {} } } as unknown as ViewContext;

describe("PartialRenderer", () => {
  let lc: LookupContext;
  beforeEach(() => {
    lc = new LookupContext();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders a bare partial", async () => {
    vi.spyOn(lc, "find").mockReturnValue(makeFakeTemplate("partial body"));
    const result = await new PartialRenderer(lc).render("users/card", ctx, undefined);
    expect(result.body).toBe("partial body");
  });

  it("renders a partial with locals", async () => {
    const fake = makeFakeTemplate("Hello Alice");
    vi.spyOn(lc, "find").mockReturnValue(fake);
    await new PartialRenderer(lc, { locals: { name: "Alice" } }).render(
      "users/card",
      ctx,
      undefined,
    );
    expect(fake.render).toHaveBeenCalledWith(
      ctx,
      { name: "Alice" },
      null,
      { addToStack: true },
      expect.any(Function),
    );
  });

  it("looks up partial with underscore prefix", async () => {
    const spy = vi.spyOn(lc, "find");
    await (async () =>
      new PartialRenderer(lc, { locals: { name: "Alice" }, formats: ["html"] }).render(
        "users/card",
        ctx,
        undefined,
      ))().catch(() => {});
    expect(spy).toHaveBeenCalledWith("users/card", [], true, ["name"], { formats: ["html"] });
  });

  it("raises MissingTemplate when partial cannot be found", async () => {
    expect(() => new PartialRenderer(lc).render("users/missing", ctx, undefined)).toThrow(
      MissingTemplate,
    );
  });
});

describe("ObjectRenderer", () => {
  let lc: LookupContext;
  beforeEach(() => {
    lc = new LookupContext();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("binds object under local variable derived from partial path", async () => {
    const fake = makeFakeTemplate("user body");
    vi.spyOn(lc, "find").mockReturnValue(fake);
    const user = { name: "Alice" };
    await new ObjectRenderer(lc).renderObjectWithPartial(user, "users/user", ctx, undefined);
    expect(fake.render).toHaveBeenCalledWith(
      ctx,
      expect.objectContaining({ user }),
      null,
      { addToStack: true },
      expect.any(Function),
    );
  });

  it("binds object under the as: option name", async () => {
    const fake = makeFakeTemplate();
    vi.spyOn(lc, "find").mockReturnValue(fake);
    const user = { name: "Alice" };
    await new ObjectRenderer(lc, { as: "person" }).renderObjectWithPartial(
      user,
      "users/user",
      ctx,
      undefined,
    );
    expect(fake.render).toHaveBeenCalledWith(
      ctx,
      expect.objectContaining({ person: user }),
      null,
      { addToStack: true },
      expect.any(Function),
    );
  });

  it("derives partial path from toPartialPath()", async () => {
    vi.spyOn(lc, "find").mockReturnValue(makeFakeTemplate("account body"));
    const result = await new ObjectRenderer(lc).renderObjectDerivePartial(
      { toPartialPath: () => "accounts/account" },
      ctx,
      undefined,
    );
    expect(result.body).toBe("account body");
  });

  it("raises when object has no toPartialPath", async () => {
    expect(() => new ObjectRenderer(lc).renderObjectDerivePartial(null, ctx, undefined)).toThrow(
      new ArgumentError(
        "'nil' is not an ActiveModel-compatible object. It must implement #to_partial_path.",
      ),
    );
  });
});

describe("CollectionRenderer", () => {
  let lc: LookupContext;
  beforeEach(() => {
    lc = new LookupContext();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders each element in a collection", async () => {
    const fake = makeFakeTemplate();
    (fake.render as ReturnType<typeof vi.fn>)
      .mockReturnValueOnce("Alice")
      .mockReturnValueOnce("Bob");
    vi.spyOn(lc, "find").mockReturnValue(fake);
    const result = await new CollectionRenderer(lc).renderCollectionWithPartial(
      ["a", "b"],
      "users/user",
      ctx,
      undefined,
    );
    expect(String(result.body)).toBe("AliceBob");
  });

  it("returns empty body for an empty collection", async () => {
    vi.spyOn(lc, "find").mockReturnValue(makeFakeTemplate());
    const result = await new CollectionRenderer(lc).renderCollectionWithPartial(
      [],
      "users/user",
      ctx,
      undefined,
    );
    expect(result.body).toBeNull();
  });

  it("exposes ${as}_counter and ${as}_iteration locals", async () => {
    const calls: Array<Record<string, unknown>> = [];
    const fake: RenderableTemplate = {
      identifier: "f",
      format: "html",
      render: vi.fn().mockImplementation((_view: unknown, l: Record<string, unknown>) => {
        calls.push({ ...l });
        return Promise.resolve("x");
      }),
    };
    vi.spyOn(lc, "find").mockReturnValue(fake);
    await new CollectionRenderer(lc).renderCollectionWithPartial(
      ["a", "b"],
      "users/user",
      ctx,
      undefined,
    );
    expect(calls[0]).toMatchObject({ user: "a", user_counter: 0 });
    expect(calls[1]).toMatchObject({ user: "b", user_counter: 1 });
    expect(calls[0]["user_iteration"]).toBeInstanceOf(PartialIteration);
  });

  it("uses as: option to name the collection variable", async () => {
    const calls: Array<Record<string, unknown>> = [];
    const fake: RenderableTemplate = {
      identifier: "f",
      format: "html",
      render: vi.fn().mockImplementation((_view: unknown, l: Record<string, unknown>) => {
        calls.push({ ...l });
        return Promise.resolve("x");
      }),
    };
    vi.spyOn(lc, "find").mockReturnValue(fake);
    await new CollectionRenderer(lc, { as: "person" }).renderCollectionWithPartial(
      ["a"],
      "users/user",
      ctx,
      undefined,
    );
    expect(calls[0]).toMatchObject({ person: "a", person_counter: 0 });
  });

  it("renders spacer_template between items", async () => {
    const itemTmpl = makeFakeTemplate();
    (itemTmpl.render as ReturnType<typeof vi.fn>).mockReturnValueOnce("A").mockReturnValueOnce("B");
    const spacerTmpl = makeFakeTemplate("|");
    vi.spyOn(lc, "find").mockImplementation((name) => (name === "spacer" ? spacerTmpl : itemTmpl));
    const result = await new CollectionRenderer(lc, {
      spacerTemplate: "spacer",
    }).renderCollectionWithPartial(["a", "b"], "users/user", ctx, undefined);
    expect(String(result.body)).toBe("A|B");
  });

  it("derives partial from toPartialPath() for homogeneous collection", async () => {
    const fake = makeFakeTemplate();
    (fake.render as ReturnType<typeof vi.fn>).mockReturnValueOnce("P1").mockReturnValueOnce("P2");
    vi.spyOn(lc, "find").mockReturnValue(fake);
    const posts = [{ toPartialPath: () => "posts/post" }, { toPartialPath: () => "posts/post" }];
    const result = await new CollectionRenderer(lc).renderCollectionDerivePartial(
      posts,
      ctx,
      undefined,
    );
    expect(String(result.body)).toBe("P1P2");
  });
});

describe("PartialIteration", () => {
  it("tracks index, first, and last", () => {
    const iter = new PartialIteration(3);
    expect(iter.isFirst()).toBe(true);
    expect(iter.isLast()).toBe(false);
    iter.iterateBang();
    expect(iter.index).toBe(1);
    iter.iterateBang();
    expect(iter.isLast()).toBe(true);
  });
});
