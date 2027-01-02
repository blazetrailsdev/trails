import { describe, expectTypeOf, it } from "vitest";
import { Book } from "./book.js";
import Memo, { SignalRecord, TrafficLight } from "./traffic-light.js";

class Postcard extends TrafficLight {
  static {
    this.serialize("long_state");
    this.enum("location", { north: 0, south: 1 });
  }
}

class Telegram extends TrafficLight {
  static {
    this.enum("rank", { low: 0, urgent: 2 });
  }
}

class Beacon extends TrafficLight {
  static {
    this.attribute("id", "date");
  }
}

class Token extends SignalRecord {
  static {
    this.attribute("id", "uuid");
  }
}

class CountedToken extends Token {
  static {
    this.attribute("id", "integer");
  }
}

class Signpost extends SignalRecord {
  static {
    this.attribute("label", "string");
  }

  get label(): string {
    return "north";
  }
}

class NumberedSignpost extends Signpost {
  static {
    this.attribute("label", "integer");
  }
}

class Junction extends TrafficLight {
  static {
    this.primaryKey = ["location", "state"];
  }
}

interface Parcel {
  weigh(): number;
}

class Parcel extends SignalRecord {
  static {
    this.attribute("nick", "integer");
  }

  weigh(): number {
    return this.nick;
  }
}

abstract class Notice extends SignalRecord {
  static {
    this.abstractClass = true;
    this.attribute("nick", "integer");
  }
}

class Poster extends Notice {}

class Misfit extends SignalRecord {
  static {
    this.attribute("nick", "integer");
  }

  // @ts-expect-error the class's own member still has to match the superclass's
  declare rank: Date;
}

describe("a subclass that changes an inherited attribute's type", () => {
  it("is typed by its own call where the attribute has no column", () => {
    const trafficLight = new TrafficLight();
    expectTypeOf(trafficLight.nick).toEqualTypeOf<unknown>();
    expectTypeOf(trafficLight.nickWas()).toEqualTypeOf<unknown>();
    expectTypeOf(trafficLight.handle).toEqualTypeOf<unknown>();
    expectTypeOf(trafficLight.rank).toEqualTypeOf<"low" | "high">();
    expectTypeOf(trafficLight.rankChange()).toEqualTypeOf<
      ["low" | "high", "low" | "high"] | null
    >();
    expectTypeOf(new Memo().nick).toEqualTypeOf<unknown>();
    expectTypeOf(new Memo().nickWas()).toEqualTypeOf<unknown>();
    expectTypeOf(new Parcel().nick).toEqualTypeOf<number>();
    expectTypeOf(new Poster().nick).toEqualTypeOf<number>();
  });

  it("is typed by its own call where the attribute has a column", () => {
    const trafficLight = new TrafficLight();
    expectTypeOf(trafficLight.state).toEqualTypeOf<string>();
    expectTypeOf(trafficLight.stateWas()).toEqualTypeOf<string>();
    trafficLight.state = "red";
    // @ts-expect-error a string attribute does not take a date
    trafficLight.state = new Date();
  });

  it("is typed by its own call where a superclass has the column", () => {
    const postcard = new Postcard();
    expectTypeOf(postcard.long_state).toEqualTypeOf<unknown>();
    expectTypeOf(postcard.location).toEqualTypeOf<"north" | "south" | null>();
    expectTypeOf(postcard.state).toEqualTypeOf<string>();
    expectTypeOf(new TrafficLight().long_state).toEqualTypeOf<string>();
  });

  it("is typed by its own call where the attribute is the primary key", () => {
    expectTypeOf(new TrafficLight().id).toEqualTypeOf<number>();
    expectTypeOf(new Beacon().id).toEqualTypeOf<Temporal.PlainDate>();
    expectTypeOf(new Token().id).toEqualTypeOf<string>();
    expectTypeOf(new CountedToken().id).toEqualTypeOf<number>();
  });

  it("keeps the reader that a superclass writes", () => {
    expectTypeOf(new NumberedSignpost().label).toEqualTypeOf<string>();
    expectTypeOf(new NumberedSignpost().labelWas()).toEqualTypeOf<number>();
  });

  it("takes a composite key over a superclass's scalar one", () => {
    const junction = new Junction();
    junction.id = ["north", "red"];
  });

  it("redefines a superclass's enum", () => {
    expectTypeOf(new Telegram().rank).toEqualTypeOf<"low" | "urgent">();
  });

  it("keeps the superclass's own types and members", () => {
    expectTypeOf(new SignalRecord().nick).toEqualTypeOf<string>();
    expectTypeOf(new SignalRecord().state).toEqualTypeOf<number>();
    expectTypeOf(new TrafficLight().sealed()).toEqualTypeOf<number>();
    expectTypeOf(TrafficLight.recent().take()).resolves.toEqualTypeOf<TrafficLight | null>();
    expectTypeOf(
      TrafficLight.where({ rank: "low" }).recent().take(),
    ).resolves.toEqualTypeOf<TrafficLight | null>();
    expectTypeOf(
      Telegram.where({ id: 1 }).recent().take(),
    ).resolves.toEqualTypeOf<Telegram | null>();
    // @ts-expect-error Book is not a SignalRecord
    void Book.all().recent();
    // @ts-expect-error Telegram is not a Book
    void Telegram.all().top(1);
    // @ts-expect-error Telegram is not a Book
    void Telegram.all().limitBy(1);
    expectTypeOf(TrafficLight.all().inState(1).take()).resolves.toExtend<SignalRecord | null>();
    void Misfit;
  });
});
