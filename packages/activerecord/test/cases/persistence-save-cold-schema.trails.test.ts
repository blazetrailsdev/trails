import { describe, it, expect } from "vitest";
import { Base, RecordInvalid } from "../../lib/index.js";
import { UnknownAttributeError } from "@blazetrails/activemodel";
import { fixtures } from "../support/use-fixtures.js";

describe("Persistence#save on a record built against a cold schema cache (trails)", () => {
  fixtures([]);

  it("save runs the validations and reports the blank attribute", async () => {
    class Topic extends Base {
      static {
        this.validates("title", { presence: true });
      }
    }
    Base.connectionPool().schemaCache.clearBang();
    const topic = new Topic();
    expect(topic.hasAttribute("title")).toBe(false);

    expect(await topic.save()).toBe(false);
    expect(topic.errors.fullMessages).toEqual(["Title can't be blank"]);
  });

  it("save! raises RecordInvalid for the blank attribute", async () => {
    class Topic extends Base {
      static {
        this.validates("title", { presence: true });
      }
    }
    Base.connectionPool().schemaCache.clearBang();
    const topic = new Topic();
    expect(topic.hasAttribute("title")).toBe(false);

    await expect(topic.saveBang()).rejects.toBeInstanceOf(RecordInvalid);
  });

  it("save completes the column attributes of a record built before the schema loaded", async () => {
    class Bird extends Base {}
    Base.connectionPool().schemaCache.clearBang();
    const bird = new Bird();
    expect(await bird.save()).toBe(true);
    expect(bird.id).not.toBeNull();
  });

  it("setAttributes loads the schema of a record built before it, and still raises for an unknown name", async () => {
    class Topic extends Base {}
    Base.connectionPool().schemaCache.clearBang();
    const topic = new Topic();
    await topic.setAttributes({ title: "cold" });
    expect(topic.readAttribute("title")).toBe("cold");
    expect(await topic.save()).toBe(true);
    expect((await Topic.find(topic.id)).readAttribute("title")).toBe("cold");

    await Topic.resetColumnInformation();
    Base.connectionPool().schemaCache.clearBang();
    await expect(new Topic().setAttributes({ nope: 1 })).rejects.toBeInstanceOf(
      UnknownAttributeError,
    );
  });

  it("save! completes a timestamped record built before the schema loaded", async () => {
    class Topic extends Base {}
    Base.connectionPool().schemaCache.clearBang();
    const topic = new Topic();
    await topic.saveBang();
    expect(topic.readAttribute("created_at")).not.toBeNull();
    expect((await Topic.find(topic.id)).id).toEqual(topic.id);
  });

  it("save completes the column attributes of a record built cold on a table without a primary key", async () => {
    class Matey extends Base {
      static {
        this.tableName = "mateys";
      }
    }
    Base.connectionPool().schemaCache.clearBang();
    const matey = new Matey();
    expect(matey.hasAttribute("weight")).toBe(false);
    expect(await matey.save()).toBe(true);
    expect(matey.hasAttribute("weight")).toBe(true);
    expect(await Matey.count()).toBe(1);
  });
});
