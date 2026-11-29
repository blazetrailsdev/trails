import type {} from "@blazetrails/vitest-matchers";
import { afterEach, describe, expect, it } from "vitest";
import "@blazetrails/activesupport/core-ext/string/inflections";
import { isBlank, isPresent } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { Enumerable, Struct, include } from "@blazetrails/ruby-compat";
import { Jbuilder } from "../lib/jbuilder.js";

type Json = Jbuilder;
type Result = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const jbuild = (...args: ConstructorParameters<typeof Jbuilder>): Result =>
  new Jbuilder(...args).attributesBang();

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

  it("single key", () => {
    const result = jbuild((json: Json) => {
      json.content("hello");
    });

    expect(result["content"]).toEqual("hello");
  });

  it("single key with false value", () => {
    const result = jbuild((json: Json) => {
      json.content(false);
    });

    expect(result["content"]).toEqual(false);
  });

  it("single key with nil value", () => {
    const result = jbuild((json: Json) => {
      json.content(null);
    });

    expect(Object.hasOwn(result, "content")).toBeTruthy();
    expect(result["content"]).toBeNull();
  });

  it("multiple keys", () => {
    const result = jbuild((json: Json) => {
      json.title("hello");
      json.content("world");
    });

    expect(result["title"]).toEqual("hello");
    expect(result["content"]).toEqual("world");
  });

  it("extracting from object", () => {
    const person = new (Struct.new("name", "age"))("David", 32);

    const result = jbuild((json: Json) => {
      json.extractBang(person, "name", "age");
    });

    expect(result["name"]).toEqual("David");
    expect(result["age"]).toEqual(32);
  });

  it("extracting from object using call style", () => {
    const person = new (Struct.new("name", "age"))("David", 32);

    const result = jbuild((json: Json) => {
      json.call(person, "name", "age");
    });

    expect(result["name"]).toEqual("David");
    expect(result["age"]).toEqual(32);
  });

  it("extracting from hash", () => {
    const person = { name: "Jim", age: 34 };

    const result = jbuild((json: Json) => {
      json.extractBang(person, "name", "age");
    });

    expect(result["name"]).toEqual("Jim");
    expect(result["age"]).toEqual(34);
  });

  it("nesting single child with block", () => {
    const result = jbuild((json: Json) => {
      json.author(() => {
        json.name("David");
        json.age(32);
      });
    });

    expect(result["author"]["name"]).toEqual("David");
    expect(result["author"]["age"]).toEqual(32);
  });

  it("empty block handling", () => {
    const result = jbuild((json: Json) => {
      json.foo("bar");
      json.author(() => {});
    });

    expect(result["foo"]).toEqual("bar");
    expect(!Object.hasOwn(result, "author")).toBeTruthy();
  });

  it("blocks are additive", () => {
    const result = jbuild((json: Json) => {
      json.author(() => {
        json.name("David");
      });

      json.author(() => {
        json.age(32);
      });
    });

    expect(result["author"]["name"]).toEqual("David");
    expect(result["author"]["age"]).toEqual(32);
  });

  it("nested blocks are additive", () => {
    const result = jbuild((json: Json) => {
      json.author(() => {
        json.name(() => {
          json.first("David");
        });
      });

      json.author(() => {
        json.name(() => {
          json.last("Heinemeier Hansson");
        });
      });
    });

    expect(result["author"]["name"]["first"]).toEqual("David");
    expect(result["author"]["name"]["last"]).toEqual("Heinemeier Hansson");
  });

  it("support merge! method", () => {
    const result = jbuild((json: Json) => {
      json.mergeBang({ foo: "bar" });
    });

    expect(result["foo"]).toEqual("bar");
  });

  it("support merge! method in a block", () => {
    const result = jbuild((json: Json) => {
      json.author(() => {
        json.mergeBang({ name: "Pavel" });
      });
    });

    expect(result["author"]["name"]).toEqual("Pavel");
  });

  it("support merge! method with Jbuilder instance", () => {
    const obj = jbuild((json: Json) => {
      json.foo("bar");
    });

    const result = jbuild((json: Json) => {
      json.mergeBang(obj);
    });

    expect(result["foo"]).toEqual("bar");
  });

  it("blocks are additive via extract syntax", () => {
    const person = new Person("Pavel", 27);

    const result = jbuild((json: Json) => {
      json.author(person, "age");
      json.author(person, "name");
    });

    expect(result["author"]["name"]).toEqual("Pavel");
    expect(result["author"]["age"]).toEqual(27);
  });

  it("arrays are additive", () => {
    const result = jbuild((json: Json) => {
      json.arrayBang(["foo"]);
      json.arrayBang(["bar"]);
    });

    expect(result).toEqual(["foo", "bar"]);
  });

  it("nesting multiple children with block", () => {
    const result = jbuild((json: Json) => {
      json.comments(() => {
        json.childBang(() => json.content("hello"));
        json.childBang(() => json.content("world"));
      });
    });

    expect(result["comments"][0]["content"]).toEqual("hello");
    expect(result["comments"][1]["content"]).toEqual("world");
  });

  it("nesting single child with inline extract", () => {
    const person = new Person("David", 32);

    const result = jbuild((json: Json) => {
      json.author(person, "name", "age");
    });

    expect(result["author"]["name"]).toEqual("David");
    expect(result["author"]["age"]).toEqual(32);
  });

  it("nesting multiple children from array", () => {
    const comments = [new Comment("hello", 1), new Comment("world", 2)];

    const result = jbuild((json: Json) => {
      json.comments(comments, "content");
    });

    expect(Object.keys(result["comments"][0])).toEqual(["content"]);
    expect(result["comments"][0]["content"]).toEqual("hello");
    expect(result["comments"][1]["content"]).toEqual("world");
  });

  it("nesting multiple children from array when child array is empty", () => {
    const comments: unknown[] = [];

    const result = jbuild((json: Json) => {
      json.name("Parent");
      json.comments(comments, "content");
    });

    expect(result["name"]).toEqual("Parent");
    expect(result["comments"]).toEqual([]);
  });

  it("nesting multiple children from array with inline loop", () => {
    const comments = [new Comment("hello", 1), new Comment("world", 2)];

    const result = jbuild((json: Json) => {
      json.comments(comments, (comment: Result) => {
        json.content(comment.content);
      });
    });

    expect(Object.keys(result["comments"][0])).toEqual(["content"]);
    expect(result["comments"][0]["content"]).toEqual("hello");
    expect(result["comments"][1]["content"]).toEqual("world");
  });

  it("handles nil-collections as empty arrays", () => {
    const result = jbuild((json: Json) => {
      json.comments(null, (comment: Result) => {
        json.content(comment.content);
      });
    });

    expect(result["comments"]).toEqual([]);
  });

  it("nesting multiple children from a non-Enumerable that responds to #map", () => {
    const comments = new NonEnumerable([new Comment("hello", 1), new Comment("world", 2)]);

    const result = jbuild((json: Json) => {
      json.comments(comments, "content");
    });

    expect(Object.keys(result["comments"][0])).toEqual(["content"]);
    expect(result["comments"][0]["content"]).toEqual("hello");
    expect(result["comments"][1]["content"]).toEqual("world");
  });

  it("nesting multiple children from a non-Enumerable that responds to #map with inline loop", () => {
    const comments = new NonEnumerable([new Comment("hello", 1), new Comment("world", 2)]);

    const result = jbuild((json: Json) => {
      json.comments(comments, (comment: Result) => {
        json.content(comment.content);
      });
    });

    expect(Object.keys(result["comments"][0])).toEqual(["content"]);
    expect(result["comments"][0]["content"]).toEqual("hello");
    expect(result["comments"][1]["content"]).toEqual("world");
  });

  it("array! casts array-like objects to array before merging", () => {
    const wrappedArray = new VeryBasicWrapper(["foo", "bar"]);

    const result = jbuild((json: Json) => {
      json.arrayBang(wrappedArray);
    });

    expect(result).toEqual(["foo", "bar"]);
  });

  it("nesting multiple children from array with inline loop on root", () => {
    const comments = [new Comment("hello", 1), new Comment("world", 2)];

    const result = jbuild((json: Json) => {
      json.call(comments, (comment: Result) => {
        json.content(comment.content);
      });
    });

    expect(result[0]["content"]).toEqual("hello");
    expect(result[1]["content"]).toEqual("world");
  });

  it("array nested inside nested hash", () => {
    const result = jbuild((json: Json) => {
      json.author(() => {
        json.name("David");
        json.age(32);

        json.comments(() => {
          json.childBang(() => json.content("hello"));
          json.childBang(() => json.content("world"));
        });
      });
    });

    expect(result["author"]["comments"][0]["content"]).toEqual("hello");
    expect(result["author"]["comments"][1]["content"]).toEqual("world");
  });

  it("array nested inside array", () => {
    const result = jbuild((json: Json) => {
      json.comments(() => {
        json.childBang(() => {
          json.authors(() => {
            json.childBang(() => {
              json.name("david");
            });
          });
        });
      });
    });

    expect(result["comments"][0]["authors"][0]["name"]).toEqual("david");
  });

  it("directly set an array nested in another array", () => {
    const data = [{ department: "QA", not_in_json: "hello", names: ["John", "David"] }];

    const result = jbuild((json: Json) => {
      json.arrayBang(data, (object: Result) => {
        json.department(object["department"]);
        json.names(() => {
          json.arrayBang(object["names"]);
        });
      });
    });

    expect(result[0]["names"].at(-1)).toEqual("David");
    expect(!Object.hasOwn(result[0], "not_in_json")).toBeTruthy();
  });

  it("nested jbuilder objects", () => {
    const toNest = new Jbuilder((json: Json) => json.nested_value("Nested Test"));

    const result = jbuild((json: Json) => {
      json.value("Test");
      json.nested(toNest);
    });

    const expected = { value: "Test", nested: { nested_value: "Nested Test" } };
    expect(result).toEqual(expected);
  });

  it("nested jbuilder object via set!", () => {
    const toNest = new Jbuilder((json: Json) => json.nested_value("Nested Test"));

    const result = jbuild((json: Json) => {
      json.value("Test");
      json.setBang("nested", toNest);
    });

    const expected = { value: "Test", nested: { nested_value: "Nested Test" } };
    expect(result).toEqual(expected);
  });

  it("top-level array", () => {
    const comments = [new Comment("hello", 1), new Comment("world", 2)];

    const result = jbuild((json: Json) => {
      json.arrayBang(comments, (comment: Result) => {
        json.content(comment.content);
      });
    });

    expect(result[0]["content"]).toEqual("hello");
    expect(result[1]["content"]).toEqual("world");
  });

  it("it allows using next in array block to skip value", () => {
    const comments = [new Comment("hello", 1), new Comment("skip", 2), new Comment("world", 3)];
    const result = jbuild((json: Json) => {
      json.arrayBang(comments, (comment: Result) => {
        if (comment.id === 2) return;
        json.content(comment.content);
      });
    });

    expect(result.length).toEqual(2);
    expect(result[0]["content"]).toEqual("hello");
    expect(result[1]["content"]).toEqual("world");
  });

  it("extract attributes directly from array", () => {
    const comments = [new Comment("hello", 1), new Comment("world", 2)];

    const result = jbuild((json: Json) => {
      json.arrayBang(comments, "content", "id");
    });

    expect(result[0]["content"]).toEqual("hello");
    expect(result[0]["id"]).toEqual(1);
    expect(result[1]["content"]).toEqual("world");
    expect(result[1]["id"]).toEqual(2);
  });

  it("empty top-level array", () => {
    const comments: unknown[] = [];

    const result = jbuild((json: Json) => {
      json.arrayBang(comments, (comment: Result) => {
        json.content(comment.content);
      });
    });

    expect(result).toEqual([]);
  });

  it("dynamically set a key/value", () => {
    const result = jbuild((json: Json) => {
      json.setBang("each", "stuff");
    });

    expect(result["each"]).toEqual("stuff");
  });

  it("dynamically set a key/nested child with block", () => {
    const result = jbuild((json: Json) => {
      json.setBang("author", () => {
        json.name("David");
        json.age(32);
      });
    });

    expect(result["author"]["name"]).toEqual("David");
    expect(result["author"]["age"]).toEqual(32);
  });

  it("dynamically sets a collection", () => {
    const comments = [new Comment("hello", 1), new Comment("world", 2)];

    const result = jbuild((json: Json) => {
      json.setBang("comments", comments, "content");
    });

    expect(Object.keys(result["comments"][0])).toEqual(["content"]);
    expect(result["comments"][0]["content"]).toEqual("hello");
    expect(result["comments"][1]["content"]).toEqual("world");
  });

  it("query like object", () => {
    const result = jbuild((json: Json) => {
      json.relations(new RelationMock(), "name", "age");
    });

    expect(result["relations"].length).toEqual(2);
    expect(result["relations"][0]["name"]).toEqual("Bob");
    expect(result["relations"][1]["age"]).toEqual(50);
  });

  it("initialize via options hash", () => {
    const jbuilder = new Jbuilder({ keyFormatter: 1 as never, ignoreNil: 2 as never });
    expect((jbuilder as Result)._keyFormatter).toEqual(1);
    expect((jbuilder as Result)._ignoreNil).toEqual(2);
  });

  it("key_format! with parameter", () => {
    const result = jbuild((json: Json) => {
      json.keyFormatBang({ camelize: ["lower"] });
      json.camel_style("for JS");
    });

    expect(Object.keys(result)).toEqual(["camelStyle"]);
  });

  it("key_format! with parameter not as an array", () => {
    const result = jbuild((json: Json) => {
      json.keyFormatBang({ camelize: "lower" });
      json.camel_style("for JS");
    });

    expect(Object.keys(result)).toEqual(["camelStyle"]);
  });

  it("key_format! propagates to child elements", () => {
    const result = jbuild((json: Json) => {
      json.keyFormatBang("upcase");
      json.level1("one");
      json.level2(() => {
        json.value("two");
      });
    });

    expect(result["LEVEL1"]).toEqual("one");
    expect(result["LEVEL2"]["VALUE"]).toEqual("two");
  });

  it("key_format! resets after child element", () => {
    const result = jbuild((json: Json) => {
      json.level2(() => {
        json.keyFormatBang("upcase");
        json.value("two");
      });
      json.level1("one");
    });

    expect(result["level2"]["VALUE"]).toEqual("two");
    expect(result["level1"]).toEqual("one");
  });

  it("key_format! can be changed in child elements", () => {
    const result = jbuild((json: Json) => {
      json.keyFormatBang({ camelize: "lower" });

      json.level_one(() => {
        json.keyFormatBang("upcase");
        json.value("two");
      });
    });

    expect(Object.keys(result)).toEqual(["levelOne"]);
    expect(Object.keys(result["levelOne"])).toEqual(["VALUE"]);
  });

  it("key_format! can be changed in array!", () => {
    const result = jbuild((json: Json) => {
      json.keyFormatBang({ camelize: "lower" });

      json.level_one(() => {
        json.arrayBang([{ value: "two" }], (object: Result) => {
          json.keyFormatBang("upcase");
          json.value(object["value"]);
        });
      });
    });

    expect(Object.keys(result)).toEqual(["levelOne"]);
    expect(Object.keys(result["levelOne"][0])).toEqual(["VALUE"]);
  });

  it("key_format! with no parameter", () => {
    const result = jbuild((json: Json) => {
      json.keyFormatBang("upcase");
      json.lower("Value");
    });

    expect(Object.keys(result)).toEqual(["LOWER"]);
  });

  it("key_format! with multiple steps", () => {
    const result = jbuild((json: Json) => {
      json.keyFormatBang("upcase", "pluralize");
      json.pill("foo");
    });

    expect(Object.keys(result)).toEqual(["PILLs"]);
  });

  it("key_format! with lambda/proc", () => {
    const result = jbuild((json: Json) => {
      json.keyFormatBang((key: string) => key + " and friends");
      json.oats("foo");
    });

    expect(Object.keys(result)).toEqual(["oats and friends"]);
  });

  it("key_format! is not applied deeply by default", () => {
    const names = { first_name: "camel", last_name: "case" };
    const result = jbuild((json: Json) => {
      json.keyFormatBang({ camelize: "lower" });
      json.setBang("all_names", names);
    });

    expect(Object.keys(result["allNames"])).toEqual(["first_name", "last_name"]);
  });

  it("applying key_format! deeply can be enabled per scope", () => {
    const names = { first_name: "camel", last_name: "case" };
    const result = jbuild((json: Json) => {
      json.keyFormatBang({ camelize: "lower" });
      json.scope(() => {
        json.deepFormatKeysBang();
        json.setBang("all_names", names);
      });
      json.setBang("all_names", names);
    });

    expect(Object.keys(result["scope"]["allNames"])).toEqual(["firstName", "lastName"]);
    expect(Object.keys(result["allNames"])).toEqual(["first_name", "last_name"]);
  });

  it("applying key_format! deeply can be disabled per scope", () => {
    const names = { first_name: "camel", last_name: "case" };
    const result = jbuild((json: Json) => {
      json.keyFormatBang({ camelize: "lower" });
      json.deepFormatKeysBang();
      json.setBang("all_names", names);
      json.scope(() => {
        json.deepFormatKeysBang(false);
        json.setBang("all_names", names);
      });
    });

    expect(Object.keys(result["allNames"])).toEqual(["firstName", "lastName"]);
    expect(Object.keys(result["scope"]["allNames"])).toEqual(["first_name", "last_name"]);
  });

  it("applying key_format! deeply can be enabled globally", () => {
    const names = { first_name: "camel", last_name: "case" };

    Jbuilder.deepFormatKeys(true);
    const result = jbuild((json: Json) => {
      json.keyFormatBang({ camelize: "lower" });
      json.setBang("all_names", names);
    });

    expect(Object.keys(result["allNames"])).toEqual(["firstName", "lastName"]);
    Jbuilder._deepFormatKeys = false;
  });

  it("deep key_format! with merge!", () => {
    const hash = { camel_style: "for JS" };
    const result = jbuild((json: Json) => {
      json.keyFormatBang({ camelize: "lower" });
      json.deepFormatKeysBang();
      json.mergeBang(hash);
    });

    expect(Object.keys(result)).toEqual(["camelStyle"]);
  });

  it("deep key_format! with merge! deep", () => {
    const hash = { camel_style: { sub_attr: "for JS" } };
    const result = jbuild((json: Json) => {
      json.keyFormatBang({ camelize: "lower" });
      json.deepFormatKeysBang();
      json.mergeBang(hash);
    });

    expect(Object.keys(result["camelStyle"])).toEqual(["subAttr"]);
  });

  it("deep key_format! with set! array of hashes", () => {
    const names = [{ first_name: "camel", last_name: "case" }];
    const result = jbuild((json: Json) => {
      json.keyFormatBang({ camelize: "lower" });
      json.deepFormatKeysBang();
      json.setBang("names", names);
    });

    expect(Object.keys(result["names"][0])).toEqual(["firstName", "lastName"]);
  });

  it("deep key_format! with set! extracting hash from object", () => {
    const comment = new (Struct.new("author"))({ first_name: "camel", last_name: "case" });
    const result = jbuild((json: Json) => {
      json.keyFormatBang({ camelize: "lower" });
      json.deepFormatKeysBang();
      json.setBang("comment", comment, "author");
    });

    expect(Object.keys(result["comment"]["author"])).toEqual(["firstName", "lastName"]);
  });

  it("deep key_format! with array! of hashes", () => {
    const names = [{ first_name: "camel", last_name: "case" }];
    const result = jbuild((json: Json) => {
      json.keyFormatBang({ camelize: "lower" });
      json.deepFormatKeysBang();
      json.arrayBang(names);
    });

    expect(Object.keys(result[0])).toEqual(["firstName", "lastName"]);
  });

  it("deep key_format! with merge! array of hashes", () => {
    const names = [{ first_name: "camel", last_name: "case" }];
    const newNames = [{ first_name: "snake", last_name: "case" }];
    const result = jbuild((json: Json) => {
      json.keyFormatBang({ camelize: "lower" });
      json.deepFormatKeysBang();
      json.arrayBang(names);
      json.mergeBang(newNames);
    });

    expect(Object.keys(result[1])).toEqual(["firstName", "lastName"]);
  });

  it("deep key_format! is applied to hash extracted from object", () => {
    const comment = new (Struct.new("author"))({ first_name: "camel", last_name: "case" });
    const result = jbuild((json: Json) => {
      json.keyFormatBang({ camelize: "lower" });
      json.deepFormatKeysBang();
      json.extractBang(comment, "author");
    });

    expect(Object.keys(result["author"])).toEqual(["firstName", "lastName"]);
  });

  it("deep key_format! is applied to hash extracted from hash", () => {
    const comment = { author: { first_name: "camel", last_name: "case" } };
    const result = jbuild((json: Json) => {
      json.keyFormatBang({ camelize: "lower" });
      json.deepFormatKeysBang();
      json.extractBang(comment, "author");
    });

    expect(Object.keys(result["author"])).toEqual(["firstName", "lastName"]);
  });

  it("deep key_format! is applied to hash extracted directly from array", () => {
    const comments = [new (Struct.new("author"))({ first_name: "camel", last_name: "case" })];
    const result = jbuild((json: Json) => {
      json.keyFormatBang({ camelize: "lower" });
      json.deepFormatKeysBang();
      json.arrayBang(comments, "author");
    });

    expect(Object.keys(result[0]["author"])).toEqual(["firstName", "lastName"]);
  });

  it("default key_format!", () => {
    Jbuilder.keyFormat({ camelize: "lower" });
    const result = jbuild((json: Json) => json.camel_style("for JS"));
    expect(Object.keys(result)).toEqual(["camelStyle"]);
  });

  it("use default key formatter when configured", () => {
    Jbuilder.keyFormat();
    jbuild((json: Json) => json.key("value"));
    const formatter = Jbuilder._keyFormatter;
    const cache = (formatter as Result)._cache as Map<unknown, string>;
    expect([...cache.keys()]).toContainEqual("key");
  });

  it("ignore_nil! without a parameter", () => {
    const result = jbuild((json: Json) => {
      json.ignoreNilBang();
      json.test(null);
    });

    expect(Object.keys(result)).toBeEmpty();
  });

  it("ignore_nil! with parameter", () => {
    let result = jbuild((json: Json) => {
      json.ignoreNilBang(true);
      json.name("Bob");
      json.dne(null);
    });

    expect(Object.keys(result)).toEqual(["name"]);

    result = jbuild((json: Json) => {
      json.ignoreNilBang(false);
      json.name("Bob");
      json.dne(null);
    });

    expect(Object.keys(result)).toEqual(["name", "dne"]);
  });

  it("default ignore_nil!", () => {
    Jbuilder.ignoreNil();

    const result = jbuild((json: Json) => {
      json.name("Bob");
      json.dne(null);
    });

    expect(Object.keys(result)).toEqual(["name"]);
    Jbuilder._ignoreNil = false;
  });

  it("nil!", () => {
    const result = jbuild((json: Json) => {
      json.key("value");
      json.nilBang();
    });

    expect(result).toBeNull();
  });

  it("null!", () => {
    const result = jbuild((json: Json) => {
      json.key("value");
      json.nullBang();
    });

    expect(result).toBeNull();
  });

  it("null! in a block", () => {
    const result = jbuild((json: Json) => {
      json.author(() => {
        json.name("David");
      });

      json.author(() => {
        json.nullBang();
      });
    });

    expect(Object.hasOwn(result, "author")).toBeTruthy();
    expect(result["author"]).toBeNull();
  });

  it("empty attributes respond to empty?", () => {
    const attributes = new Jbuilder().attributesBang() as Result;
    expect(Object.keys(attributes).length === 0).toBeTruthy();
    expect(isBlank(attributes)).toBeTruthy();
    expect(!isPresent(attributes)).toBeTruthy();
  });

  it("throws ArrayError when trying to add a key to an array", () => {
    expect(() =>
      jbuild((json: Json) => {
        json.arrayBang(["foo", "bar"]);
        json.fizz("buzz");
      }),
    ).toThrow(Jbuilder.ArrayError);
  });

  it("throws NullError when trying to add properties to null", () => {
    expect(() =>
      jbuild((json: Json) => {
        json.nullBang();
        json.foo("bar");
      }),
    ).toThrow(Jbuilder.NullError);
  });

  it("throws NullError when trying to add properties to null using block syntax", () => {
    expect(() =>
      jbuild((json: Json) => {
        json.author(() => {
          json.nullBang();
        });

        json.author(() => {
          json.name("Pavel");
        });
      }),
    ).toThrow(Jbuilder.NullError);
  });

  it("throws MergeError when trying to merge array with non-empty hash", () => {
    expect(() =>
      jbuild((json: Json) => {
        json.name("Daniel");
        json.mergeBang([]);
      }),
    ).toThrow(Jbuilder.MergeError);
  });

  it("throws MergeError when trying to merge hash with array", () => {
    expect(() =>
      jbuild((json: Json) => {
        json.arrayBang();
        json.mergeBang({});
      }),
    ).toThrow(Jbuilder.MergeError);
  });

  it("throws MergeError when trying to merge invalid objects", () => {
    expect(() =>
      jbuild((json: Json) => {
        json.name("Daniel");
        json.mergeBang("Nope");
      }),
    ).toThrow(Jbuilder.MergeError);
  });

  it("respects JSON encoding customizations", () => {
    const result = JSON.parse(
      Jbuilder.encode((json: Json) => json.time(Time.parse("2018-05-13 11:51:00.485 -0400"))),
    );
    expect(result["time"]).toEqual("2018-05-13T11:51:00.485-04:00");
  });

  it("encode forwards options to new", () => {
    Jbuilder.encode({ keyFormatter: 1 as never, ignoreNil: 2 as never }, (json: Json) => {
      expect((json as Result)._keyFormatter).toEqual(1);
      expect((json as Result)._ignoreNil).toEqual(2);
    });
  });
});
