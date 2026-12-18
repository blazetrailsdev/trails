import { describe, it } from "vitest";
import {
  assertEqual,
  assertRaises,
  assertSame,
} from "@blazetrails/activesupport/testing/assertions";
import {
  Extensions as ActiveSupportExtensions,
  MissingClassError,
} from "@blazetrails/activesupport/message-pack";
import { Factory } from "@blazetrails/msgpack";
import { constSet } from "@blazetrails/ruby-compat/include";
import { Marshal } from "@blazetrails/ruby-compat/marshal";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { BinaryData } from "@blazetrails/activemodel";
import { Base } from "../../lib/index.js";
import { Value } from "../../lib/type/time.js";
import { Extensions } from "../../lib/message-pack.js";
import { fixtures } from "../support/use-fixtures.js";
import { assertNoQueries } from "../../lib/testing/query-assertions.js";
import type { Author } from "../models/author.js";
import { Binary } from "../models/binary.js";
import type { Comment } from "../models/comment.js";
import { Topic } from "../models/topic.js";
import { Post } from "../models/post.js";

constSet(TopLevel, "Binary", Binary);

describe("ActiveRecordMessagePackTest", () => {
  fixtures(["posts", "comments", "authors", "authorAddresses"]);

  let _serializer: Factory | undefined;

  function serializer(): Factory {
    if (_serializer === undefined) {
      const factory = new Factory();
      Extensions.install(factory);
      ActiveSupportExtensions.install(factory);
      ActiveSupportExtensions.installUnregisteredTypeError(factory);
      _serializer = factory;
    }
    return _serializer;
  }

  function roundtrip<T>(input: T): T {
    return serializer().load(serializer().dump(input)) as T;
  }

  it("enshrines type IDs", () => {
    const expected = {
      118: Value,
      119: BinaryData,
      120: Base,
    };

    const factory = new Factory();
    Extensions.install(factory);
    const actual = Object.fromEntries(
      factory.registeredTypes().map((entry) => [entry.type, entry.class]),
    );

    assertEqual(expected, actual);
  });

  it("roundtrips record and cached associations", async () => {
    const post = await Post.createBang({ title: "A Title", body: "A body." });
    await post.createAuthorBang({ name: "An Author" });
    await post.comments.createBang({ body: "A comment." });
    await post.comments.createBang({ body: "Another comment.", author: post.author });
    await post.comments.load();

    await assertNoQueries(() => {
      const roundtrippedPost = roundtrip(post);

      assertEqual(post, roundtrippedPost);
      assertEqual(post.author, roundtrippedPost.author);
      assertEqual(post.comments.target, roundtrippedPost.comments.target);
      assertEqual(
        post.comments.target.map((c: Comment) => c.author),
        roundtrippedPost.comments.target.map((c: Comment) => c.author),
      );

      assertSame(roundtrippedPost, roundtrippedPost.comments.target[0].post);
      assertSame(roundtrippedPost, roundtrippedPost.comments.target[1].post);
      assertSame(roundtrippedPost.author, roundtrippedPost.comments.target[1].author);
    });
  });

  it("roundtrips time attribute", () => {
    const topic = new Topic({ bonus_time: "09:30:00" });
    assertEqual(topic.attributes, roundtrip(topic).attributes);
  });

  it("roundtrips new_record? status", async () => {
    const post = new Post({ title: "A Title", body: "A body." });
    await post.createAuthorBang({ name: "An Author" });

    await assertNoQueries(() => {
      const roundtrippedPost = roundtrip(post);

      assertEqual(post.attributes, roundtrippedPost.attributes);
      assertEqual(post.isNewRecord(), roundtrippedPost.isNewRecord());
      assertEqual(post.author, roundtrippedPost.author);
      assertEqual(
        (post.author as Author).isNewRecord(),
        (roundtrippedPost.author as Author).isNewRecord(),
      );
    });
  });

  it("roundtrips binary attribute", () => {
    const binary = new Binary({ data: Marshal.dump("data") });
    assertEqual(binary.attributes, roundtrip(binary).attributes);
  });

  it("roundtrips time attribute", () => {
    const topic = new Topic({ bonus_time: "09:30:00" });
    assertEqual(topic.attributes, roundtrip(topic).attributes);
  });

  it("raises ActiveSupport::MessagePack::MissingClassError if record class no longer exists", async () => {
    const klass = class extends Post {};
    Object.defineProperty(klass, "name", { value: "SomeLegacyClass" });
    const dumped = serializer().dump(new klass({ title: "A Title", body: "A body." }));

    await assertRaises([MissingClassError], {}, () => {
      serializer().load(dumped);
    });
  });
});
