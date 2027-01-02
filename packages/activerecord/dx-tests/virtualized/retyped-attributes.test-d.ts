import { describe, expectTypeOf, it } from "vitest";
import { Book } from "./book.js";
import Memo, { Document, Letter } from "./letter.js";

class Postcard extends Letter {
  static {
    this.serialize("body");
    this.enum("state", { draft: 0, sent: 1 });
  }
}

class Telegram extends Letter {
  static {
    this.enum("rank", { low: 0, urgent: 2 });
  }
}

interface Parcel {
  weigh(): number;
}

class Parcel extends Document {
  static {
    this.attribute("nick", "integer");
  }

  weigh(): number {
    return this.nick;
  }
}

abstract class Notice extends Document {
  static {
    this.abstractClass = true;
    this.attribute("nick", "integer");
  }
}

class Poster extends Notice {}

class Misfit extends Document {
  static {
    this.attribute("nick", "integer");
  }

  // @ts-expect-error the class's own member still has to match the superclass's
  declare rank: Date;
}

describe("a subclass that changes an inherited attribute's type", () => {
  it("is typed by its own call where the attribute has no column", () => {
    const letter = new Letter();
    expectTypeOf(letter.nick).toEqualTypeOf<unknown>();
    expectTypeOf(letter.nickWas()).toEqualTypeOf<unknown>();
    expectTypeOf(letter.handle).toEqualTypeOf<unknown>();
    expectTypeOf(letter.rank).toEqualTypeOf<"low" | "high">();
    expectTypeOf(letter.rankChange()).toEqualTypeOf<["low" | "high", "low" | "high"] | null>();
    expectTypeOf(new Memo().nick).toEqualTypeOf<unknown>();
    expectTypeOf(new Memo().nickWas()).toEqualTypeOf<unknown>();
    expectTypeOf(new Parcel().nick).toEqualTypeOf<number>();
    expectTypeOf(new Poster().nick).toEqualTypeOf<number>();
  });

  it("is typed by its own call where the attribute has a column", () => {
    const letter = new Letter();
    expectTypeOf(letter.sent_at).toEqualTypeOf<number>();
    expectTypeOf(letter.sent_atWas()).toEqualTypeOf<number>();
    letter.sent_at = 1;
    // @ts-expect-error an integer attribute does not take a boolean
    letter.sent_at = true;
  });

  it("is typed by its own call where a superclass has the column", () => {
    const postcard = new Postcard();
    expectTypeOf(postcard.body).toEqualTypeOf<unknown>();
    expectTypeOf(postcard.state).toEqualTypeOf<"draft" | "sent">();
    expectTypeOf(postcard.sent_at).toEqualTypeOf<number>();
    expectTypeOf(new Letter().body).toEqualTypeOf<string | null>();
  });

  it("redefines a superclass's enum", () => {
    expectTypeOf(new Telegram().rank).toEqualTypeOf<"low" | "urgent">();
  });

  it("keeps the superclass's own types and members", () => {
    expectTypeOf(new Document().nick).toEqualTypeOf<string>();
    expectTypeOf(new Document().sent_at).toEqualTypeOf<string>();
    expectTypeOf(new Letter().sealed()).toEqualTypeOf<string>();
    expectTypeOf(Letter.recent().take()).resolves.toEqualTypeOf<Letter | null>();
    expectTypeOf(
      Letter.where({ rank: "low" }).recent().take(),
    ).resolves.toEqualTypeOf<Letter | null>();
    expectTypeOf(
      Telegram.where({ id: 1 }).recent().take(),
    ).resolves.toEqualTypeOf<Telegram | null>();
    // @ts-expect-error Book is not a Document
    void Book.all().recent();
    expectTypeOf(Letter.all().sentAt("1").take()).resolves.toExtend<Document | null>();
    void Misfit;
  });
});
