import { describe, it, expectTypeOf } from "vitest";
import type { Duration } from "@blazetrails/activesupport";
import { Base, type Relation } from "@blazetrails/activerecord";

declare const NAME: string;
declare const TYPES: string[];

class Account extends Base {
  static {
    this.hasSecurePassword();
    this.hasSecurePassword("recoveryPin", { validations: false, resetToken: false });
  }
}

class Admin extends Account {}

class Nicknamed extends Base {
  static {
    this.abstractClass = true;
    this.attribute("nick", "string");
  }
}

class Player extends Nicknamed {
  static {
    this.enum("nick", { ace: 0, king: 1 });
    this.aliasAttribute("handle", "nick");
  }
}

class Champion extends Player {
  static {
    this.enum("nick", { ace: 0, queen: 2 });
  }
}

class Session extends Base {
  static {
    this.hasSecureToken();
    this.hasSecureToken("auth_token");
    this.hasSecureToken(NAME);
  }
}

class Preference extends Base {
  declare color: string | null;

  static {
    this.store("options", { accessors: ["theme"] });
    this.storeAccessor("settings", "color", ["homepage"]);
    this.storeAccessor("spouse", "name", { prefix: "partner" });
    this.storeAccessor(NAME, "skipped");
  }
}

class Entry extends Base {
  static {
    this.delegatedType("entryable", { types: ["Message", "Access::NoticeMessage"] });
    this.delegatedType("thing", { types: ["Message"], foreignKey: "entryable_id" });
  }
}

class Leaf extends Base {
  static {
    this.delegatedType("leafable", { types: TYPES });
  }
}

class Author extends Base {
  static {
    this.hasMany("posts");
    this.acceptsNestedAttributesFor("posts", { allowDestroy: true });
  }
}

class Post extends Base {}

class Book extends Base {
  static {
    this.attribute("author_id", "integer");
  }
}

class Edge extends Base {}

class Movie extends Base {}

class Membership extends Base {
  static {
    this.primaryKey = ["club_id", "member_id"];
  }
}

describe("hasSecurePassword", () => {
  const account = new Account();

  it("reads and writes the password, its confirmation and its challenge", () => {
    expectTypeOf(account.password).toEqualTypeOf<string | null>();
    expectTypeOf(account.passwordConfirmation).toEqualTypeOf<string | null>();
    expectTypeOf(account.passwordChallenge).toEqualTypeOf<string | null>();
    expectTypeOf(account.passwordSalt).toEqualTypeOf<string | null>();
    account.password = "secret";
  });

  it("authenticates to the record or false", () => {
    expectTypeOf(account.authenticate("secret")).toEqualTypeOf<false | Account>();
    expectTypeOf(account.authenticatePassword("secret")).toEqualTypeOf<false | Account>();
  });

  it("finds by a reset token", () => {
    expectTypeOf(account.passwordResetToken).toEqualTypeOf<string>();
    expectTypeOf(account.passwordResetTokenExpiresIn).toEqualTypeOf<Duration>();
    expectTypeOf(Account.findByPasswordResetToken("t")).resolves.toEqualTypeOf<Account | null>();
    expectTypeOf(Account.findByPasswordResetTokenBang("t")).resolves.toEqualTypeOf<Account>();
    expectTypeOf(Admin.findByPasswordResetToken("t")).resolves.toEqualTypeOf<Admin | null>();
    expectTypeOf(Admin.findByPasswordResetTokenBang("t")).resolves.toEqualTypeOf<Admin>();
  });

  it("types an enum and an alias over a superclass's attribute", () => {
    const player = new Player();
    expectTypeOf(player.nick).toEqualTypeOf<"ace" | "king">();
    expectTypeOf(player.handle).toEqualTypeOf<"ace" | "king">();
    expectTypeOf(player).toExtend<Nicknamed>();
    expectTypeOf(new Champion().nick).toEqualTypeOf<"ace" | "queen">();
    expectTypeOf(new Nicknamed().nick).toEqualTypeOf<string>();
  });

  it("names the members from the attribute", () => {
    expectTypeOf(account.recoveryPin).toEqualTypeOf<string | null>();
    expectTypeOf(account.authenticateRecoveryPin("1")).toEqualTypeOf<false | Account>();
    // @ts-expect-error resetToken is false
    void account.recoveryPinResetToken;
    // @ts-expect-error misspelled
    void account.passwordConfirmatoin;
  });
});

describe("hasSecureToken", () => {
  const session = new Session();

  it("regenerates the token", () => {
    expectTypeOf(session.regenerateToken()).resolves.toEqualTypeOf<true | undefined>();
    expectTypeOf(session.regenerateAuthToken()).resolves.toEqualTypeOf<true | undefined>();
    // @ts-expect-error misspelled
    void session.regenerateAuthTokne;
  });
});

describe("storeAccessor", () => {
  const preference = new Preference();

  it("declares each accessor and its change methods", () => {
    expectTypeOf(preference.theme).toEqualTypeOf<unknown>();
    expectTypeOf(preference.homepage).toEqualTypeOf<unknown>();
    expectTypeOf(preference.partner_name).toEqualTypeOf<unknown>();
    expectTypeOf(preference.partner_nameChanged()).toEqualTypeOf<boolean>();
    expectTypeOf(preference.savedChangeToHomepage()).toEqualTypeOf<[unknown, unknown] | null>();
    // @ts-expect-error misspelled
    void preference.hompage;
  });

  it("keeps the type the model declares and skips a store that is not a literal", () => {
    expectTypeOf(preference.color).toEqualTypeOf<string | null>();
    // @ts-expect-error the store's name is not a literal
    void preference.skipped;
  });
});

describe("delegatedType", () => {
  const entry = new Entry();

  it("declares the role's members", () => {
    expectTypeOf(Entry.entryableTypes).toEqualTypeOf<string[]>();
    expectTypeOf(entry.entryableClass).toEqualTypeOf<typeof Base>();
    expectTypeOf(entry.entryableName.isMessage()).toEqualTypeOf<boolean>();
    expectTypeOf(entry.buildEntryable({ subject: "Hi" })).toEqualTypeOf<Base>();
  });

  it("declares each type's scope, predicate, reader and id", () => {
    expectTypeOf(Entry.messages()).toEqualTypeOf<Relation<Entry>>();
    expectTypeOf(Entry.all().accessNoticeMessages()).toEqualTypeOf<Relation<Entry>>();
    expectTypeOf(entry.isMessage()).toEqualTypeOf<boolean>();
    expectTypeOf(entry.isAccessNoticeMessage()).toEqualTypeOf<boolean>();
    expectTypeOf(entry.messageId).toEqualTypeOf<string | number | bigint | null | undefined>();
    expectTypeOf(entry.message).extract<Base | null>().toEqualTypeOf<Base | null>();
    // @ts-expect-error Comment is not one of the types
    void entry.isComment;
  });

  it("declares only the role's members when the types are not a literal", () => {
    expectTypeOf(new Leaf().leafableClass).toEqualTypeOf<typeof Base>();
    // @ts-expect-error the types are not a literal
    void new Leaf().isPage;
  });
});

describe("acceptsNestedAttributesFor", () => {
  it("declares the attributes writer", () => {
    expectTypeOf(new Author().setPostsAttributes).toBeCallableWith([{ title: "Hi" }]);
    expectTypeOf(new Author().setPostsAttributes([])).toEqualTypeOf<Promise<void> | void>();
    // @ts-expect-error misspelled
    void new Author().setPostAttributes;
    void Post;
  });
});

describe("an integer foreign key", () => {
  const book = new Book();
  const edge = new Edge();
  const movie = new Movie();

  it("takes what casts to a key", () => {
    expectTypeOf(book.author_id).toEqualTypeOf<string | number | bigint | null | undefined>();
    book.author_id = 1;
    book.author_id = 1n;
    book.author_id = "1";
    book.author_id = null;
    edge.source_id = 1;
    movie.movieid = 1;
  });

  it("takes the id of a model whose key is the default one", () => {
    expectTypeOf(new Author().id).toEqualTypeOf<string | number | bigint | null | undefined>();
    book.author_id = new Author().id;
    book.author_id = new Post().id;
    expectTypeOf(movie.id).toEqualTypeOf<number>();
    book.author_id = movie.id;
    edge.source_id = book.id;
  });

  it("rejects a value that is not a key", () => {
    // @ts-expect-error a boolean is stored as 1
    book.author_id = true;
    // @ts-expect-error a date is stored as NULL
    book.author_id = Temporal.PlainDate.from("2027-01-02");
    // @ts-expect-error binary data is stored as NULL
    book.author_id = new Uint8Array();
    // @ts-expect-error an array is stored as NULL
    book.author_id = [1];
    // @ts-expect-error a composite key is an array
    book.author_id = new Membership().id;
    // @ts-expect-error a boolean is stored as 1
    edge.source_id = true;
    // @ts-expect-error a date is stored as NULL
    edge.source_id = Temporal.PlainDate.from("2027-01-02");
    // @ts-expect-error binary data is stored as NULL
    edge.source_id = new Uint8Array();
    // @ts-expect-error an array is stored as NULL
    edge.source_id = [1];
  });

  it("rejects the same values as a named primary key of the default type", () => {
    // @ts-expect-error a boolean is stored as 1
    movie.movieid = true;
    // @ts-expect-error a date is stored as NULL
    movie.movieid = Temporal.PlainDate.from("2027-01-02");
    // @ts-expect-error binary data is stored as NULL
    movie.movieid = new Uint8Array();
    // @ts-expect-error an array is stored as NULL
    movie.movieid = [1];
  });
});
