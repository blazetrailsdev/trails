import "@blazetrails/date";
import type {} from "@blazetrails/vitest-matchers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Hashie } from "../lib/hashie.js";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { Logger } from "@blazetrails/ruby-compat/logger";
import { StringIO } from "@blazetrails/ruby-compat/string-io";

describe("Hashie::Mash", () => {
  let subject: InstanceType<typeof Hashie.Mash>;
  let originalLogger: Logger;

  beforeEach(() => {
    subject = new Hashie.Mash();
    originalLogger = Hashie.logger;
    Hashie.logger = new Logger(new StringIO());
  });

  afterEach(() => {
    Hashie.logger = originalLogger;
  });

  it("inherits from Hash", () => {
    expect(subject).toBeInstanceOf(Hash);
  });

  it("sets hash values through method= calls", () => {
    subject.test = "abc";
    expect(subject.get("test")).toBe("abc");
  });

  it("retrieves set values through method calls", () => {
    subject.set("test", "abc");
    expect(subject.test).toBe("abc");
  });

  it("retrieves set values through blocks", () => {
    subject.set("test", "abc");
    let value = null;
    subject.get("test", (v) => (value = v));
    expect(value).toBe("abc");
  });

  it("retrieves set values through blocks with method calls", () => {
    subject.set("test", "abc");
    let value = null;
    subject.customReader("test", (v) => (value = v));
    expect(value).toBe("abc");
  });

  it("tests for already set values when passed a ? method", () => {
    expect(subject.isTest).toBeFalsy();
    subject.test = "abc";
    expect(subject.isTest).toBeTruthy();
  });

  it("returns false on a ? method if a value has been set to nil or false", () => {
    subject.test = null;
    expect(subject.isTest).toBeFalsy();
    subject.test = false;
    expect(subject.isTest).toBeFalsy();
  });

  it("makes all [] and []= into strings for consistency", () => {
    subject.set("abc", 123);
    expect(subject.isKey("abc")).toBeTruthy();
    expect(subject.get("abc")).toBe(123);
  });

  it("has a to_s that is identical to its inspect", () => {
    subject.abc = 123;
    expect(subject.toString()).toBe(subject.inspect());
  });

  it("returns nil instead of raising an error for attribute-esque method calls", () => {
    expect(subject.abc).toBeNull();
  });

  it("returns the default value if set like Hash", () => {
    subject.setDefault(123);
    expect(subject.abc).toBe(123);
  });

  it("gracefully handles being accessed with arguments", () => {
    expect(subject.methodMissing("abc", "foobar")).toBeNull();
    subject.abc = 123;
    expect(subject.methodMissing("abc", "foobar")).toBe(123);
  });

  it("maintains indifferent access when nested", () => {
    subject.set(":a", { ":b": "c" });
    expect(subject.get(":a").get(":b")).toBe("c");
    expect(subject.get(":a").get("b")).toBe("c");
  });

  it("returns a Hashie::Mash when passed a bang method to a nonexistent key", () => {
    expect(subject.abcBang).toBeInstanceOf(Hashie.Mash);
  });

  it("returns the existing value when passed a bang method for an existing key", () => {
    subject.name = "Bob";
    expect(subject.nameBang).toBe("Bob");
  });

  it("returns a Hashie::Mash when passed an under bang method to a nonexistent key", () => {
    expect(subject.abc_).toBeInstanceOf(Hashie.Mash);
  });

  it("returns the existing value when passed an under bang method for an existing key", () => {
    subject.name = "Bob";
    expect(subject.name_).toBe("Bob");
  });

  it("#initializing_reader returns a Hashie::Mash when passed a non-existent key", () => {
    expect(subject.initializingReader(":abc")).toBeInstanceOf(Hashie.Mash);
  });

  it("allows for multi-level assignment through bang methods", () => {
    subject.authorBang.name = "Michael Bleigh";
    expect(subject.author).toEqualRuby(new Hashie.Mash({ name: "Michael Bleigh" }));
    subject.authorBang.websiteBang.url = "http://www.mbleigh.com/";
    expect(subject.author.website).toEqualRuby(new Hashie.Mash({ url: "http://www.mbleigh.com/" }));
  });

  it("allows for multi-level under bang testing", () => {
    expect(subject.author_.website_.url).toBeNull();
    expect(subject.author_.website_.isUrl).toBe(false);
    expect(subject.author).toBeNull();
  });

  it("does not call super if id is not a key", () => {
    expect(subject.id).toBeNull();
  });

  it("returns the value if id is a key", () => {
    subject.id = "Steve";
    expect(subject.id).toBe("Steve");
  });

  it("does not call super if type is not a key", () => {
    expect(subject.type).toBeNull();
  });

  it("returns the value if type is a key", () => {
    subject.type = "Steve";
    expect(subject.type).toBe("Steve");
  });

  describe(".load(filename, options = {})", () => {
    describe("if the file exists", () => {
      // PERMANENT-SKIP: packages/hashie/CLAUDE.md, "`Mash.load` and `Mash#with_accessors!` are not ported".
      it.skip("return a Mash from a file", () => {});

      // PERMANENT-SKIP: packages/hashie/CLAUDE.md, "`Mash.load` and `Mash#with_accessors!` are not ported".
      it.skip("freeze the attributes", () => {});
    });

    describe("if the files does not exists", () => {
      // PERMANENT-SKIP: packages/hashie/CLAUDE.md, "`Mash.load` and `Mash#with_accessors!` are not ported".
      it.skip("raise an ArgumentError", () => {});
    });

    describe("if the file is passed as Pathname", () => {
      // PERMANENT-SKIP: packages/hashie/CLAUDE.md, "`Mash.load` and `Mash#with_accessors!` are not ported".
      it.skip("return a Mash from a file", () => {});
    });

    describe("results are cached", () => {
      // PERMANENT-SKIP: packages/hashie/CLAUDE.md, "`Mash.load` and `Mash#with_accessors!` are not ported".
      it.skip("cache the loaded yml file", () => {});
    });

    describe("when the file has aliases in it", () => {
      // PERMANENT-SKIP: packages/hashie/CLAUDE.md, "`Mash.load` and `Mash#with_accessors!` are not ported".
      it.skip("can use the aliases and does not raise an error", () => {});

      // PERMANENT-SKIP: packages/hashie/CLAUDE.md, "`Mash.load` and `Mash#with_accessors!` are not ported".
      it.skip("can override the value of aliases", () => {});
    });

    // PERMANENT-SKIP: packages/hashie/CLAUDE.md, "`Mash.load` and `Mash#with_accessors!` are not ported".
    it.skip("continues to evaluate ERB with the default parser", () => {});

    describe("when the file has symbols", () => {
      // PERMANENT-SKIP: packages/hashie/CLAUDE.md, "`Mash.load` and `Mash#with_accessors!` are not ported".
      it.skip("can override the value of permitted_classes", () => {});

      // PERMANENT-SKIP: packages/hashie/CLAUDE.md, "`Mash.load` and `Mash#with_accessors!` are not ported".
      it.skip("uses defaults for permitted_classes", () => {});

      // PERMANENT-SKIP: packages/hashie/CLAUDE.md, "`Mash.load` and `Mash#with_accessors!` are not ported".
      it.skip("can override the value of permitted_symbols", () => {});

      // PERMANENT-SKIP: packages/hashie/CLAUDE.md, "`Mash.load` and `Mash#with_accessors!` are not ported".
      it.skip("raises an error on insufficient permitted_symbols", () => {});
    });
  });
});
