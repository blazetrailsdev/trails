import "./test-helper.js";
import type {} from "@blazetrails/vitest-matchers";
import { afterEach, describe, expect, it } from "vitest";
import "@blazetrails/activesupport/core-ext/string/inflections";
import { isBlank, isPresent } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { Enumerable, Struct, include } from "@blazetrails/ruby-compat";
import { Jbuilder } from "../lib/jbuilder.js";

type Json = Jbuilder;
type Result = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const jbuild = async (...args: Parameters<typeof Jbuilder.new>): Promise<Result> =>
  (await Jbuilder.new(...(args as []))).attributesBang();

const Comment = Struct.new("content", "id");

class NonEnumerable {
  private _collection: unknown[];

  constructor(collection: unknown[]) {
    this._collection = collection;
  }

  map<U>(fn: (element: unknown) => U): U[] {
    return this._collection.map(fn);
  }

  count(): number {
    return this._collection.length;
  }
}

class VeryBasicWrapper {
  private _thing: unknown[];

  constructor(thing: unknown[]) {
    this._thing = thing;
  }

  [Symbol.iterator](): Iterator<unknown> {
    return this._thing[Symbol.iterator]();
  }
}

class Person {
  readonly name: string;
  readonly age: number;

  constructor(name: string, age: number) {
    [this.name, this.age] = [name, age];
  }
}

class RelationMock {
  each(block: (person: Person) => void): void {
    [new Person("Bob", 30), new Person("Frank", 50)].forEach(block);
  }

  isEmpty(): boolean {
    return false;
  }
}
include(RelationMock, Enumerable);

describe("JbuilderTest", () => {
  afterEach(() => {
    Jbuilder._keyFormatter = null;
  });

  it("single key", async () => {
    const result = await jbuild(async (json: Json) => {
      await json.content("hello");
    });

    expect(result["content"]).toEqual("hello");
  });

  // PERMANENT-SKIP: docs/porting/visibility.md, "Method visibility is compile-time only (`Module#private`, `basic_obj_respond_to`'s `pub`)" — the private `method_missing` is answered directly, so it never falls through to `set!`.
  it.skip("method_missing key", async () => {
    const result = await jbuild(async (json: Json) => {
      await json.methodMissing("hello");
    });

    expect(result["methodMissing"]).toEqual("hello");
  });

  it("single key with false value", async () => {
    const result = await jbuild(async (json: Json) => {
      await json.content(false);
    });

    expect(result["content"]).toEqual(false);
  });

  it("single key with nil value", async () => {
    const result = await jbuild(async (json: Json) => {
      await json.content(null);
    });

    expect(Object.hasOwn(result, "content")).toBeTruthy();
    expect(result["content"]).toBeNull();
  });

  it("multiple keys", async () => {
    const result = await jbuild(async (json: Json) => {
      await json.title("hello");
      await json.content("world");
    });

    expect(result["title"]).toEqual("hello");
    expect(result["content"]).toEqual("world");
  });

  it("extracting from object", async () => {
    const person = new (Struct.new("name", "age"))("David", 32);

    const result = await jbuild(async (json: Json) => {
      json.extractBang(person, "name", "age");
    });

    expect(result["name"]).toEqual("David");
    expect(result["age"]).toEqual(32);
  });

  it("extracting from object using call style", async () => {
    const person = new (Struct.new("name", "age"))("David", 32);

    const result = await jbuild(async (json: Json) => {
      await json.call(person, "name", "age");
    });

    expect(result["name"]).toEqual("David");
    expect(result["age"]).toEqual(32);
  });

  it("extracting from hash", async () => {
    const person = { name: "Jim", age: 34 };

    const result = await jbuild(async (json: Json) => {
      json.extractBang(person, "name", "age");
    });

    expect(result["name"]).toEqual("Jim");
    expect(result["age"]).toEqual(34);
  });

  it("nesting single child with block", async () => {
    const result = await jbuild(async (json: Json) => {
      await json.author(async () => {
        await json.name("David");
        await json.age(32);
      });
    });

    expect(result["author"]["name"]).toEqual("David");
    expect(result["author"]["age"]).toEqual(32);
  });

  it("empty block handling", async () => {
    const result = await jbuild(async (json: Json) => {
      await json.foo("bar");
      await json.author(async () => {});
    });

    expect(result["foo"]).toEqual("bar");
    expect(!Object.hasOwn(result, "author")).toBeTruthy();
  });

  it("blocks are additive", async () => {
    const result = await jbuild(async (json: Json) => {
      await json.author(async () => {
        await json.name("David");
      });

      await json.author(async () => {
        await json.age(32);
      });
    });

    expect(result["author"]["name"]).toEqual("David");
    expect(result["author"]["age"]).toEqual(32);
  });

  it("nested blocks are additive", async () => {
    const result = await jbuild(async (json: Json) => {
      await json.author(async () => {
        await json.name(async () => {
          await json.first("David");
        });
      });

      await json.author(async () => {
        await json.name(async () => {
          await json.last("Heinemeier Hansson");
        });
      });
    });

    expect(result["author"]["name"]["first"]).toEqual("David");
    expect(result["author"]["name"]["last"]).toEqual("Heinemeier Hansson");
  });

  it("support merge! method", async () => {
    const result = await jbuild(async (json: Json) => {
      json.mergeBang({ foo: "bar" });
    });

    expect(result["foo"]).toEqual("bar");
  });

  it("support merge! method in a block", async () => {
    const result = await jbuild(async (json: Json) => {
      await json.author(async () => {
        json.mergeBang({ name: "Pavel" });
      });
    });

    expect(result["author"]["name"]).toEqual("Pavel");
  });

  it("support merge! method with Jbuilder instance", async () => {
    const obj = await jbuild(async (json: Json) => {
      await json.foo("bar");
    });

    const result = await jbuild(async (json: Json) => {
      json.mergeBang(obj);
    });

    expect(result["foo"]).toEqual("bar");
  });

  it("blocks are additive via extract syntax", async () => {
    const person = new Person("Pavel", 27);

    const result = await jbuild(async (json: Json) => {
      await json.author(person, "age");
      await json.author(person, "name");
    });

    expect(result["author"]["name"]).toEqual("Pavel");
    expect(result["author"]["age"]).toEqual(27);
  });

  it("arrays are additive", async () => {
    const result = await jbuild(async (json: Json) => {
      await json.arrayBang(["foo"]);
      await json.arrayBang(["bar"]);
    });

    expect(result).toEqual(["foo", "bar"]);
  });

  it("nesting multiple children with block", async () => {
    const result = await jbuild(async (json: Json) => {
      await json.comments(async () => {
        await json.childBang(async () => await json.content("hello"));
        await json.childBang(async () => await json.content("world"));
      });
    });

    expect(result["comments"][0]["content"]).toEqual("hello");
    expect(result["comments"][1]["content"]).toEqual("world");
  });

  it("nesting single child with inline extract", async () => {
    const person = new Person("David", 32);

    const result = await jbuild(async (json: Json) => {
      await json.author(person, "name", "age");
    });

    expect(result["author"]["name"]).toEqual("David");
    expect(result["author"]["age"]).toEqual(32);
  });

  it("nesting multiple children from array", async () => {
    const comments = [new Comment("hello", 1), new Comment("world", 2)];

    const result = await jbuild(async (json: Json) => {
      await json.comments(comments, "content");
    });

    expect(Object.keys(result["comments"][0])).toEqual(["content"]);
    expect(result["comments"][0]["content"]).toEqual("hello");
    expect(result["comments"][1]["content"]).toEqual("world");
  });

  it("nesting multiple children from array when child array is empty", async () => {
    const comments: unknown[] = [];

    const result = await jbuild(async (json: Json) => {
      await json.name("Parent");
      await json.comments(comments, "content");
    });

    expect(result["name"]).toEqual("Parent");
    expect(result["comments"]).toEqual([]);
  });

  it("nesting multiple children from array with inline loop", async () => {
    const comments = [new Comment("hello", 1), new Comment("world", 2)];

    const result = await jbuild(async (json: Json) => {
      await json.comments(comments, async (comment: Result) => {
        await json.content(comment.content);
      });
    });

    expect(Object.keys(result["comments"][0])).toEqual(["content"]);
    expect(result["comments"][0]["content"]).toEqual("hello");
    expect(result["comments"][1]["content"]).toEqual("world");
  });

  it("handles nil-collections as empty arrays", async () => {
    const result = await jbuild(async (json: Json) => {
      await json.comments(null, async (comment: Result) => {
        await json.content(comment.content);
      });
    });

    expect(result["comments"]).toEqual([]);
  });

  it("nesting multiple children from a non-Enumerable that responds to #map", async () => {
    const comments = new NonEnumerable([new Comment("hello", 1), new Comment("world", 2)]);

    const result = await jbuild(async (json: Json) => {
      await json.comments(comments, "content");
    });

    expect(Object.keys(result["comments"][0])).toEqual(["content"]);
    expect(result["comments"][0]["content"]).toEqual("hello");
    expect(result["comments"][1]["content"]).toEqual("world");
  });

  it("nesting multiple children from a non-Enumerable that responds to #map with inline loop", async () => {
    const comments = new NonEnumerable([new Comment("hello", 1), new Comment("world", 2)]);

    const result = await jbuild(async (json: Json) => {
      await json.comments(comments, async (comment: Result) => {
        await json.content(comment.content);
      });
    });

    expect(Object.keys(result["comments"][0])).toEqual(["content"]);
    expect(result["comments"][0]["content"]).toEqual("hello");
    expect(result["comments"][1]["content"]).toEqual("world");
  });

  it("array! casts array-like objects to array before merging", async () => {
    const wrappedArray = new VeryBasicWrapper(["foo", "bar"]);

    const result = await jbuild(async (json: Json) => {
      await json.arrayBang(wrappedArray);
    });

    expect(result).toEqual(["foo", "bar"]);
  });

  it("nesting multiple children from array with inline loop on root", async () => {
    const comments = [new Comment("hello", 1), new Comment("world", 2)];

    const result = await jbuild(async (json: Json) => {
      await json.call(comments, async (comment: Result) => {
        await json.content(comment.content);
      });
    });

    expect(result[0]["content"]).toEqual("hello");
    expect(result[1]["content"]).toEqual("world");
  });

  it("array nested inside nested hash", async () => {
    const result = await jbuild(async (json: Json) => {
      await json.author(async () => {
        await json.name("David");
        await json.age(32);

        await json.comments(async () => {
          await json.childBang(async () => await json.content("hello"));
          await json.childBang(async () => await json.content("world"));
        });
      });
    });

    expect(result["author"]["comments"][0]["content"]).toEqual("hello");
    expect(result["author"]["comments"][1]["content"]).toEqual("world");
  });

  it("array nested inside array", async () => {
    const result = await jbuild(async (json: Json) => {
      await json.comments(async () => {
        await json.childBang(async () => {
          await json.authors(async () => {
            await json.childBang(async () => {
              await json.name("david");
            });
          });
        });
      });
    });

    expect(result["comments"][0]["authors"][0]["name"]).toEqual("david");
  });

  it("directly set an array nested in another array", async () => {
    const data = [{ department: "QA", not_in_json: "hello", names: ["John", "David"] }];

    const result = await jbuild(async (json: Json) => {
      await json.arrayBang(data, async (object: Result) => {
        await json.department(object["department"]);
        await json.names(async () => {
          await json.arrayBang(object["names"]);
        });
      });
    });

    expect(result[0]["names"].at(-1)).toEqual("David");
    expect(!Object.hasOwn(result[0], "not_in_json")).toBeTruthy();
  });

  it("nested jbuilder objects", async () => {
    const toNest = await Jbuilder.new(async (json: Json) => await json.nested_value("Nested Test"));

    const result = await jbuild(async (json: Json) => {
      await json.value("Test");
      await json.nested(toNest);
    });

    const expected = { value: "Test", nested: { nested_value: "Nested Test" } };
    expect(result).toEqual(expected);
  });

  it("nested jbuilder object via set!", async () => {
    const toNest = await Jbuilder.new(async (json: Json) => await json.nested_value("Nested Test"));

    const result = await jbuild(async (json: Json) => {
      await json.value("Test");
      await json.setBang("nested", toNest);
    });

    const expected = { value: "Test", nested: { nested_value: "Nested Test" } };
    expect(result).toEqual(expected);
  });

  it("top-level array", async () => {
    const comments = [new Comment("hello", 1), new Comment("world", 2)];

    const result = await jbuild(async (json: Json) => {
      await json.arrayBang(comments, async (comment: Result) => {
        await json.content(comment.content);
      });
    });

    expect(result[0]["content"]).toEqual("hello");
    expect(result[1]["content"]).toEqual("world");
  });

  it("it allows using next in array block to skip value", async () => {
    const comments = [new Comment("hello", 1), new Comment("skip", 2), new Comment("world", 3)];
    const result = await jbuild(async (json: Json) => {
      await json.arrayBang(comments, async (comment: Result) => {
        if (comment.id === 2) return;
        await json.content(comment.content);
      });
    });

    expect(result.length).toEqual(2);
    expect(result[0]["content"]).toEqual("hello");
    expect(result[1]["content"]).toEqual("world");
  });

  it("extract attributes directly from array", async () => {
    const comments = [new Comment("hello", 1), new Comment("world", 2)];

    const result = await jbuild(async (json: Json) => {
      await json.arrayBang(comments, "content", "id");
    });

    expect(result[0]["content"]).toEqual("hello");
    expect(result[0]["id"]).toEqual(1);
    expect(result[1]["content"]).toEqual("world");
    expect(result[1]["id"]).toEqual(2);
  });

  it("empty top-level array", async () => {
    const comments: unknown[] = [];

    const result = await jbuild(async (json: Json) => {
      await json.arrayBang(comments, async (comment: Result) => {
        await json.content(comment.content);
      });
    });

    expect(result).toEqual([]);
  });

  it("dynamically set a key/value", async () => {
    const result = await jbuild(async (json: Json) => {
      await json.setBang("each", "stuff");
    });

    expect(result["each"]).toEqual("stuff");
  });

  it("dynamically set a key/nested child with block", async () => {
    const result = await jbuild(async (json: Json) => {
      await json.setBang("author", async () => {
        await json.name("David");
        await json.age(32);
      });
    });

    expect(result["author"]["name"]).toEqual("David");
    expect(result["author"]["age"]).toEqual(32);
  });

  it("dynamically sets a collection", async () => {
    const comments = [new Comment("hello", 1), new Comment("world", 2)];

    const result = await jbuild(async (json: Json) => {
      await json.setBang("comments", comments, "content");
    });

    expect(Object.keys(result["comments"][0])).toEqual(["content"]);
    expect(result["comments"][0]["content"]).toEqual("hello");
    expect(result["comments"][1]["content"]).toEqual("world");
  });

  it("query like object", async () => {
    const result = await jbuild(async (json: Json) => {
      await json.relations(new RelationMock(), "name", "age");
    });

    expect(result["relations"].length).toEqual(2);
    expect(result["relations"][0]["name"]).toEqual("Bob");
    expect(result["relations"][1]["age"]).toEqual(50);
  });

  it("initialize via options hash", async () => {
    const jbuilder = await Jbuilder.new({ keyFormatter: 1 as never, ignoreNil: 2 as never });
    expect((jbuilder as Result)._keyFormatter).toEqual(1);
    expect((jbuilder as Result)._ignoreNil).toEqual(2);
  });

  it("key_format! with parameter", async () => {
    const result = await jbuild(async (json: Json) => {
      json.keyFormatBang({ camelize: ["lower"] });
      await json.camel_style("for JS");
    });

    expect(Object.keys(result)).toEqual(["camelStyle"]);
  });

  it("key_format! with parameter not as an array", async () => {
    const result = await jbuild(async (json: Json) => {
      json.keyFormatBang({ camelize: "lower" });
      await json.camel_style("for JS");
    });

    expect(Object.keys(result)).toEqual(["camelStyle"]);
  });

  it("key_format! propagates to child elements", async () => {
    const result = await jbuild(async (json: Json) => {
      json.keyFormatBang("upcase");
      await json.level1("one");
      await json.level2(async () => {
        await json.value("two");
      });
    });

    expect(result["LEVEL1"]).toEqual("one");
    expect(result["LEVEL2"]["VALUE"]).toEqual("two");
  });

  it("key_format! resets after child element", async () => {
    const result = await jbuild(async (json: Json) => {
      await json.level2(async () => {
        json.keyFormatBang("upcase");
        await json.value("two");
      });
      await json.level1("one");
    });

    expect(result["level2"]["VALUE"]).toEqual("two");
    expect(result["level1"]).toEqual("one");
  });

  it("key_format! can be changed in child elements", async () => {
    const result = await jbuild(async (json: Json) => {
      json.keyFormatBang({ camelize: "lower" });

      await json.level_one(async () => {
        json.keyFormatBang("upcase");
        await json.value("two");
      });
    });

    expect(Object.keys(result)).toEqual(["levelOne"]);
    expect(Object.keys(result["levelOne"])).toEqual(["VALUE"]);
  });

  it("key_format! can be changed in array!", async () => {
    const result = await jbuild(async (json: Json) => {
      json.keyFormatBang({ camelize: "lower" });

      await json.level_one(async () => {
        await json.arrayBang([{ value: "two" }], async (object: Result) => {
          json.keyFormatBang("upcase");
          await json.value(object["value"]);
        });
      });
    });

    expect(Object.keys(result)).toEqual(["levelOne"]);
    expect(Object.keys(result["levelOne"][0])).toEqual(["VALUE"]);
  });

  it("key_format! with no parameter", async () => {
    const result = await jbuild(async (json: Json) => {
      json.keyFormatBang("upcase");
      await json.lower("Value");
    });

    expect(Object.keys(result)).toEqual(["LOWER"]);
  });

  it("key_format! with multiple steps", async () => {
    const result = await jbuild(async (json: Json) => {
      json.keyFormatBang("upcase", "pluralize");
      await json.pill("foo");
    });

    expect(Object.keys(result)).toEqual(["PILLs"]);
  });

  it("key_format! with lambda/proc", async () => {
    const result = await jbuild(async (json: Json) => {
      json.keyFormatBang((key: string) => key + " and friends");
      await json.oats("foo");
    });

    expect(Object.keys(result)).toEqual(["oats and friends"]);
  });

  it("key_format! is not applied deeply by default", async () => {
    const names = { first_name: "camel", last_name: "case" };
    const result = await jbuild(async (json: Json) => {
      json.keyFormatBang({ camelize: "lower" });
      await json.setBang("all_names", names);
    });

    expect(Object.keys(result["allNames"])).toEqual(["first_name", "last_name"]);
  });

  it("applying key_format! deeply can be enabled per scope", async () => {
    const names = { first_name: "camel", last_name: "case" };
    const result = await jbuild(async (json: Json) => {
      json.keyFormatBang({ camelize: "lower" });
      await json.scope(async () => {
        json.deepFormatKeysBang();
        await json.setBang("all_names", names);
      });
      await json.setBang("all_names", names);
    });

    expect(Object.keys(result["scope"]["allNames"])).toEqual(["firstName", "lastName"]);
    expect(Object.keys(result["allNames"])).toEqual(["first_name", "last_name"]);
  });

  it("applying key_format! deeply can be disabled per scope", async () => {
    const names = { first_name: "camel", last_name: "case" };
    const result = await jbuild(async (json: Json) => {
      json.keyFormatBang({ camelize: "lower" });
      json.deepFormatKeysBang();
      await json.setBang("all_names", names);
      await json.scope(async () => {
        json.deepFormatKeysBang(false);
        await json.setBang("all_names", names);
      });
    });

    expect(Object.keys(result["allNames"])).toEqual(["firstName", "lastName"]);
    expect(Object.keys(result["scope"]["allNames"])).toEqual(["first_name", "last_name"]);
  });

  it("applying key_format! deeply can be enabled globally", async () => {
    const names = { first_name: "camel", last_name: "case" };

    Jbuilder.deepFormatKeys(true);
    const result = await jbuild(async (json: Json) => {
      json.keyFormatBang({ camelize: "lower" });
      await json.setBang("all_names", names);
    });

    expect(Object.keys(result["allNames"])).toEqual(["firstName", "lastName"]);
    Jbuilder._deepFormatKeys = false;
  });

  it("deep key_format! with merge!", async () => {
    const hash = { camel_style: "for JS" };
    const result = await jbuild(async (json: Json) => {
      json.keyFormatBang({ camelize: "lower" });
      json.deepFormatKeysBang();
      json.mergeBang(hash);
    });

    expect(Object.keys(result)).toEqual(["camelStyle"]);
  });

  it("deep key_format! with merge! deep", async () => {
    const hash = { camel_style: { sub_attr: "for JS" } };
    const result = await jbuild(async (json: Json) => {
      json.keyFormatBang({ camelize: "lower" });
      json.deepFormatKeysBang();
      json.mergeBang(hash);
    });

    expect(Object.keys(result["camelStyle"])).toEqual(["subAttr"]);
  });

  it("deep key_format! with set! array of hashes", async () => {
    const names = [{ first_name: "camel", last_name: "case" }];
    const result = await jbuild(async (json: Json) => {
      json.keyFormatBang({ camelize: "lower" });
      json.deepFormatKeysBang();
      await json.setBang("names", names);
    });

    expect(Object.keys(result["names"][0])).toEqual(["firstName", "lastName"]);
  });

  it("deep key_format! with set! extracting hash from object", async () => {
    const comment = new (Struct.new("author"))({ first_name: "camel", last_name: "case" });
    const result = await jbuild(async (json: Json) => {
      json.keyFormatBang({ camelize: "lower" });
      json.deepFormatKeysBang();
      await json.setBang("comment", comment, "author");
    });

    expect(Object.keys(result["comment"]["author"])).toEqual(["firstName", "lastName"]);
  });

  it("deep key_format! with array! of hashes", async () => {
    const names = [{ first_name: "camel", last_name: "case" }];
    const result = await jbuild(async (json: Json) => {
      json.keyFormatBang({ camelize: "lower" });
      json.deepFormatKeysBang();
      await json.arrayBang(names);
    });

    expect(Object.keys(result[0])).toEqual(["firstName", "lastName"]);
  });

  it("deep key_format! with merge! array of hashes", async () => {
    const names = [{ first_name: "camel", last_name: "case" }];
    const newNames = [{ first_name: "snake", last_name: "case" }];
    const result = await jbuild(async (json: Json) => {
      json.keyFormatBang({ camelize: "lower" });
      json.deepFormatKeysBang();
      await json.arrayBang(names);
      json.mergeBang(newNames);
    });

    expect(Object.keys(result[1])).toEqual(["firstName", "lastName"]);
  });

  it("deep key_format! is applied to hash extracted from object", async () => {
    const comment = new (Struct.new("author"))({ first_name: "camel", last_name: "case" });
    const result = await jbuild(async (json: Json) => {
      json.keyFormatBang({ camelize: "lower" });
      json.deepFormatKeysBang();
      json.extractBang(comment, "author");
    });

    expect(Object.keys(result["author"])).toEqual(["firstName", "lastName"]);
  });

  it("deep key_format! is applied to hash extracted from hash", async () => {
    const comment = { author: { first_name: "camel", last_name: "case" } };
    const result = await jbuild(async (json: Json) => {
      json.keyFormatBang({ camelize: "lower" });
      json.deepFormatKeysBang();
      json.extractBang(comment, "author");
    });

    expect(Object.keys(result["author"])).toEqual(["firstName", "lastName"]);
  });

  it("deep key_format! is applied to hash extracted directly from array", async () => {
    const comments = [new (Struct.new("author"))({ first_name: "camel", last_name: "case" })];
    const result = await jbuild(async (json: Json) => {
      json.keyFormatBang({ camelize: "lower" });
      json.deepFormatKeysBang();
      await json.arrayBang(comments, "author");
    });

    expect(Object.keys(result[0]["author"])).toEqual(["firstName", "lastName"]);
  });

  it("default key_format!", async () => {
    Jbuilder.keyFormat({ camelize: "lower" });
    const result = await jbuild(async (json: Json) => await json.camel_style("for JS"));
    expect(Object.keys(result)).toEqual(["camelStyle"]);
  });

  it("use default key formatter when configured", async () => {
    Jbuilder.keyFormat();
    await jbuild(async (json: Json) => await json.key("value"));
    const formatter = Jbuilder._keyFormatter;
    const cache = (formatter as Result)._cache as Map<unknown, string>;
    expect([...cache.keys()]).toContainEqual("key");
  });

  it("ignore_nil! without a parameter", async () => {
    const result = await jbuild(async (json: Json) => {
      json.ignoreNilBang();
      await json.test(null);
    });

    expect(Object.keys(result)).toBeEmpty();
  });

  it("ignore_nil! with parameter", async () => {
    let result = await jbuild(async (json: Json) => {
      json.ignoreNilBang(true);
      await json.name("Bob");
      await json.dne(null);
    });

    expect(Object.keys(result)).toEqual(["name"]);

    result = await jbuild(async (json: Json) => {
      json.ignoreNilBang(false);
      await json.name("Bob");
      await json.dne(null);
    });

    expect(Object.keys(result)).toEqual(["name", "dne"]);
  });

  it("default ignore_nil!", async () => {
    Jbuilder.ignoreNil();

    const result = await jbuild(async (json: Json) => {
      await json.name("Bob");
      await json.dne(null);
    });

    expect(Object.keys(result)).toEqual(["name"]);
    Jbuilder._ignoreNil = false;
  });

  it("nil!", async () => {
    const result = await jbuild(async (json: Json) => {
      await json.key("value");
      json.nilBang();
    });

    expect(result).toBeNull();
  });

  it("null!", async () => {
    const result = await jbuild(async (json: Json) => {
      await json.key("value");
      json.nullBang();
    });

    expect(result).toBeNull();
  });

  it("null! in a block", async () => {
    const result = await jbuild(async (json: Json) => {
      await json.author(async () => {
        await json.name("David");
      });

      await json.author(async () => {
        json.nullBang();
      });
    });

    expect(Object.hasOwn(result, "author")).toBeTruthy();
    expect(result["author"]).toBeNull();
  });

  it("empty attributes respond to empty?", async () => {
    const attributes = (await Jbuilder.new()).attributesBang() as Result;
    expect(Object.keys(attributes).length === 0).toBeTruthy();
    expect(isBlank(attributes)).toBeTruthy();
    expect(!isPresent(attributes)).toBeTruthy();
  });

  it("throws ArrayError when trying to add a key to an array", async () => {
    await expect(
      jbuild(async (json: Json) => {
        await json.arrayBang(["foo", "bar"]);
        await json.fizz("buzz");
      }),
    ).rejects.toThrow(Jbuilder.ArrayError);
  });

  it("throws NullError when trying to add properties to null", async () => {
    await expect(
      jbuild(async (json: Json) => {
        json.nullBang();
        await json.foo("bar");
      }),
    ).rejects.toThrow(Jbuilder.NullError);
  });

  it("throws NullError when trying to add properties to null using block syntax", async () => {
    await expect(
      jbuild(async (json: Json) => {
        await json.author(async () => {
          json.nullBang();
        });

        await json.author(async () => {
          await json.name("Pavel");
        });
      }),
    ).rejects.toThrow(Jbuilder.NullError);
  });

  it("throws MergeError when trying to merge array with non-empty hash", async () => {
    await expect(
      jbuild(async (json: Json) => {
        await json.name("Daniel");
        json.mergeBang([]);
      }),
    ).rejects.toThrow(Jbuilder.MergeError);
  });

  it("throws MergeError when trying to merge hash with array", async () => {
    await expect(
      jbuild(async (json: Json) => {
        await json.arrayBang();
        json.mergeBang({});
      }),
    ).rejects.toThrow(Jbuilder.MergeError);
  });

  it("throws MergeError when trying to merge invalid objects", async () => {
    await expect(
      jbuild(async (json: Json) => {
        await json.name("Daniel");
        json.mergeBang("Nope");
      }),
    ).rejects.toThrow(Jbuilder.MergeError);
  });

  it("respects JSON encoding customizations", async () => {
    const result = JSON.parse(
      await Jbuilder.encode(
        async (json: Json) => await json.time(Time.parse("2018-05-13 11:51:00.485 -0400")),
      ),
    );
    expect(result["time"]).toEqual("2018-05-13T11:51:00.485-04:00");
  });

  it("encode forwards options to new", async () => {
    await Jbuilder.encode({ keyFormatter: 1 as never, ignoreNil: 2 as never }, (json: Json) => {
      expect((json as Result)._keyFormatter).toEqual(1);
      expect((json as Result)._ignoreNil).toEqual(2);
    });
  });
});
