import { beforeEach, describe, expect, it, vi } from "vitest";
import { Base } from "@blazetrails/actionview";
import { LookupContext } from "@blazetrails/actionview/lookup-context";
import { TemplateError } from "@blazetrails/actionview/template/error";
import { TestController } from "@blazetrails/actionview/test-case";
import { FixtureResolver } from "@blazetrails/actionview/testing/resolvers";
import { Notifications, seconds } from "@blazetrails/activesupport";
import { travel, travelTo } from "@blazetrails/activesupport/testing/time-helpers";
import { Enumerable, include, NotImplementedError } from "@blazetrails/ruby-compat";
import { Trails } from "@blazetrails/trailties";
import { Time } from "@blazetrails/date";
import { CollectionRenderer } from "../lib/collection-renderer.js";
import { Post, Racer } from "./test-helper.js";

type Result = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const POST_PARTIAL = `
    json.extractBang(post, "id", "body");
    if (Object.hasOwn(localAssigns, "includeTitle") ? localAssigns.includeTitle : false) await json.title(post.title);
    await json.author(async () => {
      const [first_name, last_name] = post.authorName.split(/\\s+(.*)/s);
      await json.first_name(first_name);
      await json.last_name(last_name);
    });
`;

const COLLECTION_PARTIAL = `
    json.extractBang(collection, "id", "name");
`;

const RACER_PARTIAL = `
    json.extractBang(racer, "id", "name");
`;

const PARTIALS: Record<string, string> = {
  "_partial.json.jbuilder": "await json.content(content)",
  "_post.json.jbuilder": POST_PARTIAL,
  "racers/_racer.json.jbuilder": RACER_PARTIAL,
  "_collection.json.jbuilder": COLLECTION_PARTIAL,

  "_post.html.tse": "Hello world!",
};

const AUTHOR_NAMES = ["David Heinemeier Hansson", "Pavel Pravosud"];
const POSTS = Array.from(
  { length: 10 },
  (_, i) => new Post(i + 1, `Title ${i + 1}`, `Post #${i + 1}`, AUTHOR_NAMES[i % 2]),
);

const buildView = async (options: {
  fixtures: Record<string, string>;
  assigns?: Record<string, unknown>;
}): Promise<Base> => {
  const resolver = new FixtureResolver(options.fixtures);
  const lookupContext = new LookupContext([resolver], {}, [""]);
  const controller = await TestController.new();

  const view = new (Base.withEmptyTemplateCache())(
    lookupContext,
    options.assigns ?? {},
    controller,
  ) as Base & Record<string, unknown>;

  view.viewCacheDependencies = () => [];
  view.combinedFragmentCacheKey = (key: unknown) => [key];
  view.cacheFragmentName = (key: unknown) => key;
  view.fragmentNameWithDigest = (key: unknown) => key;

  return view;
};

const renderWithoutParsing = async (
  source: string,
  assigns: Record<string, unknown> = {},
): Promise<string> => {
  const view = await buildView({
    fixtures: { ...PARTIALS, "source.json.jbuilder": source },
    assigns,
  });
  return (await view.render({ template: "source" })) as string;
};

const render = async (source: string, assigns: Record<string, unknown> = {}): Promise<Result> =>
  JSON.parse(await renderWithoutParsing(source, assigns));

const expectsNeverNew = () => vi.spyOn(CollectionRenderer.prototype, "renderCollectionWithPartial");

describe("JbuilderTemplateTest", () => {
  beforeEach(async () => {
    await (Trails.cache as unknown as { clear(): Promise<void> }).clear();
    vi.restoreAllMocks();
  });

  it("basic template", async () => {
    const result = await render('await json.content("hello")');
    expect(result["content"]).toEqual("hello");
  });

  // PERMANENT-SKIP: docs/porting/visibility.md, "Method visibility is compile-time only (`Module#private`, `basic_obj_respond_to`'s `pub`)" — the private `method_missing` is answered directly, so it never falls through to `set!`.
  it.skip("method_missing can be used as a key", async () => {
    const result = await render('await json.methodMissing("hello")');
    expect(result).toEqual({ methodMissing: "hello" });
  });

  it("partial by name with top-level locals", async () => {
    const result = await render('await json.partialBang("partial", { content: "hello" })');
    expect(result["content"]).toEqual("hello");
  });

  it("partial by name with nested locals", async () => {
    const result = await render(
      'await json.partialBang("partial", { locals: { content: "hello" } })',
    );
    expect(result["content"]).toEqual("hello");
  });

  it("partial by name with hash value omission (punning) as last statement [3.1+]", async () => {
    const result = await render(`
      const content = "hello"
      await json.partialBang("partial", { content })
    `);
    expect(result["content"]).toEqual("hello");
  });

  it("partial by options containing nested locals", async () => {
    const result = await render(
      'await json.partialBang({ partial: "partial", locals: { content: "hello" } })',
    );
    expect(result["content"]).toEqual("hello");
  });

  it("partial by options containing top-level locals", async () => {
    const result = await render('await json.partialBang({ partial: "partial", content: "hello" })');
    expect(result["content"]).toEqual("hello");
  });

  it("partial for Active Model", async () => {
    const result = await render("await json.partialBang(this.racer)", {
      racer: new Racer(123, "Chris Harris"),
    });
    expect(result["id"]).toEqual(123);
    expect(result["name"]).toEqual("Chris Harris");
  });

  it("partial collection by name with symbol local", async () => {
    const result = await render(
      'await json.partialBang("post", { collection: this.posts, as: "post" })',
      { posts: POSTS },
    );
    expect(result.length).toEqual(10);
    expect(result[4]["body"]).toEqual("Post #5");
    expect(result[2]["author"]["last_name"]).toEqual("Heinemeier Hansson");
    expect(result[5]["author"]["first_name"]).toEqual("Pavel");
  });

  it("partial collection by name with caching", async () => {
    const result = await render(
      'await json.partialBang("post", { collection: this.posts, cached: true, as: "post" })',
      { posts: POSTS },
    );
    expect(result.length).toEqual(10);
    expect(result[4]["body"]).toEqual("Post #5");
    expect(result[2]["author"]["last_name"]).toEqual("Heinemeier Hansson");
    expect(result[5]["author"]["first_name"]).toEqual("Pavel");
  });

  it("partial collection by name with string local", async () => {
    const result = await render(
      'await json.partialBang("post", { collection: this.posts, as: "post" })',
      { posts: POSTS },
    );
    expect(result.length).toEqual(10);
    expect(result[4]["body"]).toEqual("Post #5");
    expect(result[2]["author"]["last_name"]).toEqual("Heinemeier Hansson");
    expect(result[5]["author"]["first_name"]).toEqual("Pavel");
  });

  it("partial collection by options", async () => {
    const result = await render(
      'await json.partialBang({ partial: "post", collection: this.posts, as: "post" })',
      { posts: POSTS },
    );
    expect(result.length).toEqual(10);
    expect(result[4]["body"]).toEqual("Post #5");
    expect(result[2]["author"]["last_name"]).toEqual("Heinemeier Hansson");
    expect(result[5]["author"]["first_name"]).toEqual("Pavel");
  });

  it("nil partial collection by name", async () => {
    const spy = expectsNeverNew();
    expect(
      await render('await json.partialBang("post", { collection: this.posts, as: "post" })', {
        posts: null,
      }),
    ).toEqual([]);
    expect(spy).not.toHaveBeenCalled();
  });

  it("nil partial collection by options", async () => {
    const spy = expectsNeverNew();
    expect(
      await render(
        'await json.partialBang({ partial: "post", collection: this.posts, as: "post" })',
        { posts: null },
      ),
    ).toEqual([]);
    expect(spy).not.toHaveBeenCalled();
  });

  it("array of partials", async () => {
    const result = await render(
      'await json.arrayBang(this.posts, { partial: "post", as: "post" })',
      {
        posts: POSTS,
      },
    );
    expect(result.length).toEqual(10);
    expect(result[4]["body"]).toEqual("Post #5");
    expect(result[2]["author"]["last_name"]).toEqual("Heinemeier Hansson");
    expect(result[5]["author"]["first_name"]).toEqual("Pavel");
  });

  it("empty array of partials from empty collection", async () => {
    const spy = expectsNeverNew();
    expect(
      await render('await json.arrayBang(this.posts, { partial: "post", as: "post" })', {
        posts: [],
      }),
    ).toEqual([]);
    expect(spy).not.toHaveBeenCalled();
  });

  it("empty array of partials from nil collection", async () => {
    const spy = expectsNeverNew();
    expect(
      await render('await json.arrayBang(this.posts, { partial: "post", as: "post" })', {
        posts: null,
      }),
    ).toEqual([]);
    expect(spy).not.toHaveBeenCalled();
  });

  it("single partial under key", async () => {
    const result = await render('await json.post(this.post, { partial: "post", as: "post" })', {
      post: POSTS[0],
    });
    expect(result["post"]["body"]).toEqual("Post #1");
    expect(result["post"]["author"]["last_name"]).toEqual("Heinemeier Hansson");
    expect(result["post"]["author"]["first_name"]).toEqual("David");
  });

  it("single partial under key with local", async () => {
    const result = await render(
      'await json.post(this.post, { partial: "post", as: "post", includeTitle: true })',
      { post: POSTS[0] },
    );
    expect(result["post"]["title"]).toEqual("Title 1");
  });

  it("array of partials under key", async () => {
    const result = await render('await json.posts(this.posts, { partial: "post", as: "post" })', {
      posts: POSTS,
    });
    expect(result["posts"].length).toEqual(10);
    expect(result["posts"][4]["body"]).toEqual("Post #5");
    expect(result["posts"][2]["author"]["last_name"]).toEqual("Heinemeier Hansson");
    expect(result["posts"][5]["author"]["first_name"]).toEqual("Pavel");
  });

  it("array of partials under key with local", async () => {
    const result = await render(
      'await json.posts(this.posts, { partial: "post", as: "post", includeTitle: true })',
      { posts: POSTS },
    );
    expect(result["posts"][0]["title"]).toEqual("Title 1");
    expect(result["posts"][1]["title"]).toEqual("Title 2");
  });

  it("empty array of partials under key from nil collection", async () => {
    const spy = expectsNeverNew();
    const result = await render('await json.posts(this.posts, { partial: "post", as: "post" })', {
      posts: null,
    });
    expect(result["posts"]).toEqual([]);
    expect(spy).not.toHaveBeenCalled();
  });

  it("empty array of partials under key from an empty collection", async () => {
    const spy = expectsNeverNew();
    const result = await render('await json.posts(this.posts, { partial: "post", as: "post" })', {
      posts: [],
    });
    expect(result["posts"]).toEqual([]);
    expect(spy).not.toHaveBeenCalled();
  });

  it("object fragment caching", async () => {
    await render(`
      await json.cacheBang("cache-key", async () => {
        await json.name("Hit")
      })
    `);

    const hit = await render('await json.cacheBang("cache-key", async () => {})');
    expect(hit["name"]).toEqual("Hit");
  });

  it("conditional object fragment caching", async () => {
    await render(`
      await json.cacheIfBang(true, "cache-key", async () => {
        await json.a("Hit")
      })

      await json.cacheIfBang(false, "cache-key", async () => {
        await json.b("Hit")
      })
    `);

    const result = await render(`
      await json.cacheIfBang(true, "cache-key", async () => {
        await json.a("Miss")
      })

      await json.cacheIfBang(false, "cache-key", async () => {
        await json.b("Miss")
      })
    `);

    expect(result["a"]).toEqual("Hit");
    expect(result["b"]).toEqual("Miss");
  });

  it("object fragment caching with expiry", async () => {
    travelTo(Time.iso8601("2018-05-12T11:29:00-04:00"));

    await render(`
      await json.cacheBang("cache-key", { expiresIn: 60 }, async () => {
        await json.name("Hit")
      })
    `);

    travel(seconds(30));

    let result = await render(`
      await json.cacheBang("cache-key", { expiresIn: 60 }, async () => {
        await json.name("Miss")
      })
    `);

    expect(result["name"]).toEqual("Hit");

    travel(seconds(31));

    result = await render(`
      await json.cacheBang("cache-key", { expiresIn: 60 }, async () => {
        await json.name("Miss")
      })
    `);

    expect(result["name"]).toEqual("Miss");
  });

  it("object root caching", async () => {
    await render(`
      await json.cacheRootBang("cache-key", async () => {
        await json.name("Hit")
      })
    `);

    expect(
      await (Trails.cache as unknown as { read(k: string): unknown }).read(
        "jbuilder/root/cache-key",
      ),
    ).toEqual(JSON.stringify({ name: "Hit" }));

    const result = await render(`
      await json.cacheRootBang("cache-key", async () => {
        await json.name("Miss")
      })
    `);

    expect(result["name"]).toEqual("Hit");
  });

  it("array fragment caching", async () => {
    await render(`
      await json.cacheBang("cache-key", async () => {
        await json.arrayBang(["a", "b", "c"])
      })
    `);

    expect(await render('await json.cacheBang("cache-key", async () => {})')).toEqual([
      "a",
      "b",
      "c",
    ]);
  });

  it("array root caching", async () => {
    await render(`
      await json.cacheRootBang("cache-key", async () => {
        await json.arrayBang(["a", "b", "c"])
      })
    `);

    expect(
      await (Trails.cache as unknown as { read(k: string): unknown }).read(
        "jbuilder/root/cache-key",
      ),
    ).toEqual(JSON.stringify(["a", "b", "c"]));

    expect(
      await render(`
      await json.cacheRootBang("cache-key", async () => {
        await json.arrayBang(["d", "e", "f"])
      })
    `),
    ).toEqual(["a", "b", "c"]);
  });

  it("failing to cache root after JSON structures have been defined", async () => {
    await expect(
      render(`
        await json.name("Kaboom")
        await json.cacheRootBang("cache-key", async () => {
          await json.name("Miss")
        })
      `),
    ).rejects.toThrow(TemplateError);
  });

  it("empty fragment caching", async () => {
    await render('await json.cacheBang("nothing", async () => {})');

    let result: Result = null;

    await expect(
      (async () => {
        result = await render(`
          await json.foo("bar")
          await json.cacheBang("nothing", async () => {})
        `);
      })(),
    ).resolves.not.toThrow();

    expect(result["foo"]).toEqual("bar");
  });

  it("cache instrumentation", async () => {
    const payloads: Record<string, Result> = {};

    Notifications.subscribe("read_fragment.action_controller", (...args: unknown[]) => {
      payloads["read"] = args.at(-1);
    });
    Notifications.subscribe("write_fragment.action_controller", (...args: unknown[]) => {
      payloads["write"] = args.at(-1);
    });

    await render(`
      await json.cacheBang("cache-key", async () => {
        await json.name("Cache")
      })
    `);

    expect(payloads["read"]["key"]).toEqual("jbuilder/cache-key");
    expect(payloads["write"]["key"]).toEqual("jbuilder/cache-key");
  });

  it("camelized keys", async () => {
    const result = await render(`
      json.keyFormatBang({ camelize: ["lower"] })
      await json.first_name("David")
    `);

    expect(result["firstName"]).toEqual("David");
  });

  it("returns an empty array for an empty collection", async () => {
    const spy = expectsNeverNew();
    const result = await render(
      'await json.arrayBang(this.posts, { partial: "post", as: "post", cached: true })',
      { posts: [] },
    );

    expect(result).toEqual([]);
    expect(spy).not.toHaveBeenCalled();
  });

  it("works with an enumerable object", async () => {
    const enumerableClass = class {
      each(block: (x: unknown) => void) {
        [].forEach(block);
      }
    };
    include(enumerableClass, Enumerable);

    const result = await render(
      'await json.arrayBang(this.posts, { partial: "post", as: "post", cached: true })',
      { posts: new enumerableClass() },
    );

    expect(result).toEqual([]);
  });

  it("supports the cached: true option", async () => {
    let result = await render(
      'await json.arrayBang(this.posts, { partial: "post", as: "post", cached: true })',
      { posts: POSTS },
    );

    expect(result.length).toEqual(10);
    expect(result[4]["body"]).toEqual("Post #5");
    expect(result[2]["author"]["last_name"]).toEqual("Heinemeier Hansson");
    expect(result[5]["author"]["first_name"]).toEqual("Pavel");

    const expected = {
      id: 1,
      body: "Post #1",
      author: {
        first_name: "David",
        last_name: "Heinemeier Hansson",
      },
    };

    expect(await (Trails.cache as unknown as { read(k: string): unknown }).read("post-1")).toEqual(
      expected,
    );

    result = await render(
      'await json.arrayBang(this.posts, { partial: "post", as: "post", cached: true })',
      { posts: POSTS },
    );

    expect(result.length).toEqual(10);
    expect(result[4]["body"]).toEqual("Post #5");
    expect(result[2]["author"]["last_name"]).toEqual("Heinemeier Hansson");
    expect(result[5]["author"]["first_name"]).toEqual("Pavel");
  });

  it("supports the cached: ->() {} option", async () => {
    let result = await render(
      'await json.arrayBang(this.posts, { partial: "post", as: "post", cached: (post) => [post, "foo"] })',
      { posts: POSTS },
    );

    expect(result.length).toEqual(10);
    expect(result[4]["body"]).toEqual("Post #5");
    expect(result[2]["author"]["last_name"]).toEqual("Heinemeier Hansson");
    expect(result[5]["author"]["first_name"]).toEqual("Pavel");

    const expected = {
      id: 1,
      body: "Post #1",
      author: {
        first_name: "David",
        last_name: "Heinemeier Hansson",
      },
    };

    expect(
      await (Trails.cache as unknown as { read(k: string): unknown }).read("post-1/foo"),
    ).toEqual(expected);

    result = await render(
      'await json.arrayBang(this.posts, { partial: "post", as: "post", cached: (post) => [post, "foo"] })',
      { posts: POSTS },
    );

    expect(result.length).toEqual(10);
    expect(result[4]["body"]).toEqual("Post #5");
    expect(result[2]["author"]["last_name"]).toEqual("Heinemeier Hansson");
    expect(result[5]["author"]["first_name"]).toEqual("Pavel");
  });

  it("raises an error on a render call with the :layout option", async () => {
    let error: Error | null = null;
    await expect(
      (async () => {
        try {
          await render(
            'await json.arrayBang(this.posts, { partial: "post", as: "post", layout: "layout" })',
            {
              posts: POSTS,
            },
          );
        } catch (e) {
          error = (e as { cause?: Error }).cause ?? (e as Error);
          throw error;
        }
      })(),
    ).rejects.toThrow(NotImplementedError);

    expect(error!.message).toEqual(
      "The `:layout' option is not supported in collection rendering.",
    );
  });

  it("raises an error on a render call with the :spacer_template option", async () => {
    let error: Error | null = null;
    await expect(
      (async () => {
        try {
          await render(
            'await json.arrayBang(this.posts, { partial: "post", as: "post", spacerTemplate: "template" })',
            { posts: POSTS },
          );
        } catch (e) {
          error = (e as { cause?: Error }).cause ?? (e as Error);
          throw error;
        }
      })(),
    ).rejects.toThrow(NotImplementedError);

    expect(error!.message).toEqual(
      "The `:spacer_template' option is not supported in collection rendering.",
    );
  });
});
