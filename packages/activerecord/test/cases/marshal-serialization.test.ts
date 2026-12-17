import { readFile } from "fs/promises";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { File as RubyFile } from "@blazetrails/ruby-compat/file";
import { Marshal } from "@blazetrails/ruby-compat/marshal";
import { Base } from "../../lib/base.js";
import { TEST_ROOT } from "../config.js";
import { formatVersion, setFormatVersion } from "../../lib/marshalling.js";
import { fixtures } from "../support/use-fixtures.js";
import { Topic } from "../models/topic.js";
import "../models/reply.js";

describe("MarshalSerializationTest", () => {
  fixtures(["topics"]);

  let previousFormatVersion: 6.1 | 7.1;

  beforeEach(() => {
    previousFormatVersion = formatVersion();
  });

  afterEach(() => {
    setFormatVersion(previousFormatVersion);
  });

  async function marshalFixture(fileName: string): Promise<string> {
    return readFile(await marshalFixturePath(fileName), "latin1");
  }

  async function marshalFixturePath(fileName: string): Promise<string> {
    return RubyFile.expandPath(
      `support/marshal_compatibility_fixtures/${(await Base.leaseConnection()).adapterName}/${fileName}.dump`,
      TEST_ROOT,
    );
  }

  // PERMANENT-SKIP: Ruby-written Marshal blobs are not loaded (docs/porting/runtime-facts.md, "Runtime facts Node does not expose").
  it.skip("deserializing rails 6 1 marshal basic", async () => {
    const topic = Marshal.load(await marshalFixture("rails_6_1_topic")) as Topic;

    expect(topic.isNewRecord()).toBeFalsy();
    expect(topic.id).toBe(1);
    expect(topic.title).toBe("The First Topic");
    expect(topic.content).toBe("Have a nice day");
  });

  // PERMANENT-SKIP: Ruby-written Marshal blobs are not loaded (docs/porting/runtime-facts.md, "Runtime facts Node does not expose").
  it.skip("deserializing rails 6 1 marshal with loaded association cache", async () => {
    const topic = Marshal.load(await marshalFixture("rails_6_1_topic_associations")) as Topic;

    expect(topic.isNewRecord()).toBeFalsy();
    expect(topic.id).toBe(1);
    expect(topic.title).toBe("The First Topic");
    expect(topic.content).toBe("Have a nice day");
    expect(topic.association("replies").isLoaded()).toBeTruthy();
    expect((await topic.replies.first())!.association("topic").isLoaded()).toBeTruthy();
  });

  // PERMANENT-SKIP: Ruby-written Marshal blobs are not loaded (docs/porting/runtime-facts.md, "Runtime facts Node does not expose").
  it.skip("deserializing rails 7 1 marshal basic", async () => {
    const topic = Marshal.load(await marshalFixture("rails_7_1_topic")) as Topic;

    expect(topic.isNewRecord()).toBeFalsy();
    expect(topic.id).toBe(1);
    expect(topic.title).toBe("The First Topic");
    expect(topic.content).toBe("Have a nice day");
  });

  // PERMANENT-SKIP: Ruby-written Marshal blobs are not loaded (docs/porting/runtime-facts.md, "Runtime facts Node does not expose").
  it.skip("deserializing rails 7 1 marshal with loaded association cache", async () => {
    const topic = Marshal.load(await marshalFixture("rails_7_1_topic_associations")) as Topic;

    expect(topic.isNewRecord()).toBeFalsy();
    expect(topic.id).toBe(1);
    expect(topic.title).toBe("The First Topic");
    expect(topic.content).toBe("Have a nice day");
    expect(topic.association("replies").isLoaded()).toBeTruthy();
    expect((await topic.replies.first())!.association("topic").isLoaded()).toBeTruthy();
    expect(await (await topic.replies.first())!.topic).toBe(topic);
  });

  it("rails 6 1 rountrip", async () => {
    let topic = await Topic.find(1);
    await topic.replies;
    topic = Marshal.load(Marshal.dump(topic)) as Topic;

    expect(topic.isNewRecord()).toBeFalsy();
    expect(topic.id).toBe(1);
    expect(topic.title).toBe("The First Topic");
    expect(topic.content).toBe("Have a nice day");
    expect(topic.association("replies").isLoaded()).toBeTruthy();
  });

  // PERMANENT-SKIP: `format_version = 7.1` after `Base` includes `Marshalling::Methods` does not reach `Base` (docs/porting/modules.md, "A Ruby module is a JS object or a JS class").
  it.skip("rails 7 1 rountrip", async () => {
    setFormatVersion(7.1);

    let topic = await Topic.find(1);
    for (const reply of await topic.replies) await reply.topic;
    expect(await topic.replies.size()).not.toBe(0);
    for (const reply of await topic.replies) {
      expect(await reply.topic).toBe(topic);
    }

    topic.association("openReplies");
    expect(topic.isAssociationCached("openReplies")).toBe(true);
    expect(topic.association("openReplies").isLoaded()).toBeFalsy();

    topic = Marshal.load(Marshal.dump(topic)) as Topic;

    expect(topic.isNewRecord()).toBeFalsy();
    expect(topic.id).toBe(1);
    expect(topic.title).toBe("The First Topic");
    expect(topic.content).toBe("Have a nice day");
    expect(topic.association("replies").isLoaded()).toBeTruthy();

    expect(topic.association("openReplies").isLoaded()).toBeFalsy();

    expect(await topic.replies.size()).not.toBe(0);
    for (const reply of await topic.replies) {
      expect(await reply.topic).toBe(topic);
    }
  });
});
