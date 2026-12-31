import { describe, it, expectTypeOf } from "vitest";
import {
  Base,
  CollectionProxy,
  AssociationProxy,
  Relation,
  type AssociationNotLoaded,
  type Preloaded,
} from "@blazetrails/activerecord";
import type { Float } from "@blazetrails/ruby-compat/numeric";
class User extends Base {
  static {
    this.attribute("name", "string");
    this.attribute("email", "string");
    this.attribute("admin", "boolean", { default: false });
    this.scope("written", () => Post.where({ published: true }));
  }
}

class Tag extends Base {
  static {
    this.attribute("name", "string");
  }
}

class Author extends Base {
  static {
    this.attribute("name", "string");
    this.hasMany("comments");
    this.hasAndBelongsToMany("tags");
    this.hasOne("profile");
  }
}

class Profile extends Base {
  static {
    this.attribute("bio", "string");
    this.attribute("author_id", "integer");
    this.belongsTo("author");
    this.hasOne("avatar");
  }
}

class Avatar extends Base {
  static {
    this.attribute("url", "string");
    this.belongsTo("profile");
  }
}

class Post extends Base {
  static {
    this.attribute("title", "string");
    this.attribute("published", "boolean");
    this.scope("published", function (this: Relation<Post>) {
      return this.where({ published: true });
    });
    this.scope("recent", function (this: Relation<Post>, sinceDays: number) {
      void sinceDays;
      return this.where({});
    });
    this.scope("authors", () => User.where({ admin: true }));
    this.scope("maybeAuthors", (all?: boolean) => (all ? null : User.all()));
    this.scope("drafts", () => Post.where({ published: false }));
  }
}

class Task extends Base {
  static {
    this.attribute("status", "integer");
    this.enum("status", { low: 0, high: 1 });
  }
}

class UiAction extends Base {
  static {
    this.attribute("kind", "string");
    this.belongsTo("task");
  }

  static ofKind(kind: string) {
    return this.where({ kind });
  }

  static newestFirst(): Relation<UiAction> {
    return this.order({ id: "desc" });
  }

  static latestOfKind(kind: string, limit = 5) {
    return this.where({ kind }).newestFirst().limit(limit);
  }

  static async latest(): Promise<UiAction | null> {
    return this.all().newestFirst().first();
  }

  static sorted<T extends typeof UiAction>(
    this: T,
    direction: "asc" | "desc" = "desc",
  ): Relation<InstanceType<T>> {
    return this.order({ id: direction });
  }

  static keyed<T extends typeof UiAction, K extends string>(this: T, key: K): [InstanceType<T>, K] {
    return [new this() as InstanceType<T>, key];
  }

  static built<M extends UiAction>(this: new (...args: never[]) => M, kind: string): Relation<M> {
    return (this as unknown as typeof UiAction).ofKind(kind) as unknown as Relation<M>;
  }

  static recent<T extends typeof UiAction>(this: T): Relation<InstanceType<T>> {
    return this.order({ id: "desc" }) as unknown as Relation<InstanceType<T>>;
  }

  static blueprint<M extends UiAction>(this: { prototype: M }): M {
    return this.prototype;
  }

  static either<T extends typeof UiAction, K = InstanceType<T>>(this: T, other?: K): K {
    return other as K;
  }

  static parse(value: string): string;
  static parse(value: number): number;
  static parse(value: string | number): string | number {
    return value;
  }

  static reset(): string {
    return "reset";
  }

  private static hidden() {
    return this.all();
  }
}

class Archive extends UiAction {
  static {
    this.attribute("reason", "string");
  }

  static override latest(): Promise<Archive> {
    return this.where({ reason: "because" }).firstBang();
  }

  static explained(): Relation<Archive> {
    return this.where({ reason: "because" });
  }
}

class StoryDep extends Base {
  declare readonly _schemaColumns?: "id" | "story_id" | (string & {});
}

class Notice extends Base {
  static newestFirst(): Relation<Notice> {
    return this.order({ id: "desc" });
  }
}

class Topic extends Base {
  static {
    this.attribute("name", "string");
  }

  static search(name: string): Relation<Topic> {
    return this.where({ name });
  }
}

class Person extends Base {
  static {
    this.attribute("name", "string");
    this.attribute("email", "string");
  }

  static search(email: string): Relation<Person> {
    return this.where({ email });
  }
}

class Label extends Base {
  static {
    this.attribute("name", "string");
  }

  static search(name: string): Relation<Label> {
    return this.where({ name });
  }
}

class BigRecord extends Base {
  static {
    this.attribute("score", "big_integer");
    this.attribute("smallId", "big_integer");
  }
}

class Event extends Base {
  static {
    this.attribute("starts_at", "datetime");
    this.attribute("starts_on", "date");
    this.attribute("duration", "time");
    this.attribute("overloaded_float", "float");
  }
}

abstract class AbstractCompany extends Base {
  static sequence = "companies_nonstd_seq";

  static {
    this.abstractClass = true;
    this.scope("ordered", function (this: Relation<AbstractCompany>, direction = "asc") {
      return this.order({ id: direction });
    });
  }
}

class Company extends AbstractCompany {
  private static firms = 0;

  static {
    this.attribute("name", "string");
    this.belongsTo("firm");
    this.scope("ofFirstFirm", function (this: Relation<Company>) {
      return this.where({ id: 1 });
    });
    this.scope("newest", function (this: Relation<Company>) {
      return this.order({ id: "desc" });
    });
    this.enum("status", { active: 0, suspended: 1 });
  }
}

abstract class SpecialCo extends Company {
  static newest(): Relation<SpecialCo> {
    return this.order({ id: "asc" });
  }
}

class Firm extends Company {
  static {
    this.attribute("firm_name", "string");
    this.scope("newest", function (this: Relation<Firm>) {
      return this.order({ id: "desc" });
    });
  }
}

describe("virtualized patterns — trails-tsc injects declares + auto-imports", () => {
  it("attributes resolve to their declared type", () => {
    const u = new User({ name: "dean", email: "d@example.com", admin: false });
    expectTypeOf(u.name).toBeString();
    expectTypeOf(u.email).toBeString();
    expectTypeOf(u.admin).toBeBoolean();
  });

  it("an attribute writer takes what the type casts, and nothing else", () => {
    const u = new User({ name: "dean", email: "d@example.com", admin: false });
    u.admin = "1";
    // @ts-expect-error a boolean attribute does not cast an object
    u.admin = { any: "thing" };
    expectTypeOf(u.adminWas()).toBeBoolean();
  });

  it("big_integer attribute resolves to bigint", () => {
    const r = new BigRecord({ score: 2n ** 62n });
    expectTypeOf(r.score).toEqualTypeOf<bigint>();
    expectTypeOf(r.smallId).toEqualTypeOf<bigint>();
  });

  it("hasMany resolves to AssociationProxy<Target>", async () => {
    const author = new Author({ name: "dean" });
    expectTypeOf(author.comments).toEqualTypeOf<AssociationProxy<Comment>>();
    expectTypeOf(await author.comments).toEqualTypeOf<Comment[]>();
    expectTypeOf(author.comments.target.length).toBeNumber();
    expectTypeOf(author.comments[0]).toEqualTypeOf<Comment | undefined>();
  });

  it("association() helper keeps the full CollectionProxy API", async () => {
    const author = new Author({ name: "dean" });
    const proxy = author.comments;
    expectTypeOf(proxy).toMatchTypeOf<CollectionProxy<Comment>>();
    expectTypeOf(await proxy.first()).toEqualTypeOf<Comment | null>();
    expectTypeOf(await proxy.toArray()).toEqualTypeOf<Comment[]>();
  });

  it("hasAndBelongsToMany mirrors hasMany shape", () => {
    const author = new Author({ name: "dean" });
    expectTypeOf(author.tags).toEqualTypeOf<AssociationProxy<Tag>>();
  });

  it("belongsTo reader resolves to Target | null | Promise<Target | null>, writer takes Target | null", async () => {
    const profile = new Profile({ bio: "hi", author_id: 1 });
    expectTypeOf(profile.author).toEqualTypeOf<
      | Author
      | null
      | AssociationNotLoaded<
          Author | null,
          ".includes('author') in the controller, typed Preloaded<Profile, 'author'>"
        >
    >();
    expectTypeOf(await profile.author).toEqualTypeOf<Author | null>();
    // @ts-expect-error an unloaded read may be a Promise, so it must be awaited
    void profile.author!.id;
    profile.author = null;
    // @ts-expect-error the writer takes a record, not a Promise
    profile.author = Promise.resolve(null);
  });

  it("hasOne reader resolves to Target | null | Promise<Target | null>, writer takes Target | null", async () => {
    const author = new Author({ name: "dean" });
    expectTypeOf(author.profile).toEqualTypeOf<
      | Profile
      | null
      | AssociationNotLoaded<
          Profile | null,
          ".includes('profile') in the controller, typed Preloaded<Author, 'profile'>"
        >
    >();
    expectTypeOf(await author.profile).toEqualTypeOf<Profile | null>();
    // @ts-expect-error an unloaded read may be a Promise, so it must be awaited
    void author.profile!.id;
    author.profile = null;
    // @ts-expect-error the writer takes a record, not a Promise
    author.profile = Promise.resolve(null);
  });

  it("Preloaded reads a loaded singular association without awaiting it", () => {
    const profile = new Profile({ bio: "hi", author_id: 1 }) as Preloaded<Profile, "author">;
    expectTypeOf(profile.author!.name).toEqualTypeOf<string>();
    expectTypeOf(profile).toMatchTypeOf<Profile>();
    profile.author = null;
  });

  it("Preloaded keeps a collection association's proxy", () => {
    const author = new Author({ name: "dean" }) as Preloaded<Author, "comments" | "profile">;
    expectTypeOf(author.comments).toEqualTypeOf<AssociationProxy<Comment>>();
    expectTypeOf(author.profile!.bio).toEqualTypeOf<string>();
  });

  it("includes / preload / eagerLoad infer Preloaded for the singular readers they load", async () => {
    const [byIncludes] = await Profile.includes("author");
    expectTypeOf(byIncludes).toEqualTypeOf<Preloaded<Profile, "author">>();
    expectTypeOf(byIncludes.author!.name).toEqualTypeOf<string>();
    const byPreload = await Profile.where({ bio: "hi" })
      .preload({ author: "comments" })
      .firstBang();
    expectTypeOf(byPreload.author!.name).toEqualTypeOf<string>();
    const byEagerLoad = await Author.eagerLoad(["profile", "comments"]).order("name").takeBang();
    expectTypeOf(byEagerLoad).toEqualTypeOf<Preloaded<Author, "profile">>();
    expectTypeOf(byEagerLoad.comments).toEqualTypeOf<AssociationProxy<Comment>>();
  });

  it("a name the checker cannot see, or a collection, leaves the record type alone", async () => {
    const name: string = "author";
    expectTypeOf(Profile.includes(name)).toEqualTypeOf<Relation<Profile>>();
    expectTypeOf(Author.includes("comments")).toEqualTypeOf<Relation<Author>>();
    const profile = await Profile.all().firstBang();
    // @ts-expect-error not preloaded, so the read may be a Promise
    void profile.author!.name;
  });

  it("a union-typed name or a spread array of names preloads nothing the checker can name", () => {
    const flag = Math.random() > 0.5;
    expectTypeOf(Author.includes(flag ? "profile" : "comments")).toEqualTypeOf<Relation<Author>>();
    const names: "profile"[] = [];
    expectTypeOf(Author.includes(...names)).toEqualTypeOf<Relation<Author>>();
    expectTypeOf(Author.all().preload(...names)).toEqualTypeOf<Relation<Author>>();
  });

  it("a hash inside an array preloads its keys", async () => {
    const author = await Author.includes(["comments", { profile: "author" }]).firstBang();
    expectTypeOf(author.profile!.bio).toEqualTypeOf<string>();
  });

  it("a nested spec preloads the readers of each level it names", async () => {
    const byName = await Avatar.includes({ profile: "author" }).firstBang();
    expectTypeOf(byName.profile!.bio).toEqualTypeOf<string>();
    expectTypeOf(byName.profile!.author!.name).toEqualTypeOf<string>();
    expectTypeOf(byName.profile!).toMatchTypeOf<Preloaded<Profile, "author">>();
    const byHash = await Avatar.all()
      .preload({ profile: { author: "profile" } })
      .firstBang();
    expectTypeOf(byHash.profile!.author!.profile!.bio).toEqualTypeOf<string>();
    // @ts-expect-error the spec names three levels, not four
    void byHash.profile!.author!.profile!.author!.name;
    const byArray = await Author.eagerLoad({ profile: ["author", "avatar"] }).firstBang();
    expectTypeOf(byArray.profile!.author!.name).toEqualTypeOf<string>();
    expectTypeOf(byArray.profile!.avatar!.url).toEqualTypeOf<string>();
    const bySpecs = await Author.includes({ profile: "author" }, [
      { profile: { avatar: "profile" } },
    ]).firstBang();
    expectTypeOf(bySpecs.profile!.author!.name).toEqualTypeOf<string>();
    expectTypeOf(bySpecs.profile!.avatar!.profile!.bio).toEqualTypeOf<string>();
    const chained = await Avatar.includes("profile").includes({ profile: "author" }).firstBang();
    expectTypeOf(chained.profile!.author!.name).toEqualTypeOf<string>();
  });

  it("a nested name the checker cannot see, or a collection, preloads its key only", async () => {
    const name: string = "author";
    const byString = await Avatar.includes({ profile: name }).firstBang();
    expectTypeOf(byString.profile!.bio).toEqualTypeOf<string>();
    // @ts-expect-error the nested name is not a literal, so the read may be a Promise
    void byString.profile!.author!.name;
    const flag = Math.random() > 0.5;
    const byUnion = await Avatar.includes({
      profile: flag ? "author" : "avatar",
    }).firstBang();
    // @ts-expect-error either name may be the one loaded, so the read may be a Promise
    void byUnion.profile!.author!.name;
    const byCollection = await Profile.includes({ author: "comments" }).firstBang();
    expectTypeOf(byCollection.author!.comments).toEqualTypeOf<AssociationProxy<Comment>>();
    // @ts-expect-error only the comments are nested
    void byCollection.author!.profile!.bio;
  });

  it("a record a preloading relation builds is not Preloaded", async () => {
    const relation = Profile.includes("author").where({ author_id: 1 });
    expectTypeOf(relation.new()).toEqualTypeOf<Profile>();
    expectTypeOf(relation.build()).toEqualTypeOf<Profile>();
    expectTypeOf(await relation.create()).toEqualTypeOf<Profile>();
    // @ts-expect-error a built record's reader may be a Promise
    void relation.new().author!.name;
    expectTypeOf(await relation.firstBang()).toEqualTypeOf<Preloaded<Profile, "author">>();
  });

  it("unscope / except of the preload drops Preloaded, and of anything else keeps it", () => {
    const relation = Profile.includes("author");
    expectTypeOf(relation.unscope(":includes")).toEqualTypeOf<Relation<Profile>>();
    expectTypeOf(relation.except("includes")).toEqualTypeOf<Relation<Profile, false>>();
    expectTypeOf(relation.unscope(":order")).toEqualTypeOf<typeof relation>();
    expectTypeOf(relation.except("order")).toEqualTypeOf<typeof relation>();
  });

  it("merge of a relation, or of a hash that unscopes, drops Preloaded", async () => {
    const relation = Profile.includes("author");
    const unscoped = await relation.merge(Profile.unscope(":includes")).firstBang();
    // @ts-expect-error the merged relation dropped the preload, so the read may be a Promise
    void unscoped.author!.name;
    expectTypeOf(relation.merge(Profile.all())).toEqualTypeOf<Relation<Profile>>();
    expectTypeOf(relation.merge({ unscope: [":includes"] })).toEqualTypeOf<Relation<Profile>>();
    expectTypeOf(relation.mergeBang(Profile.all())).toEqualTypeOf<Relation<Profile>>();
    expectTypeOf(relation.mergeBang(() => 1)).toEqualTypeOf<Relation<Profile, boolean>>();
    expectTypeOf(relation.merge({ limit: 1 })).toEqualTypeOf<typeof relation>();
    expectTypeOf(
      Profile.all()
        .merge(Profile.where({ bio: "hi" }))
        .includes("author"),
    ).toEqualTypeOf<typeof relation>();
  });

  it("a preloading relation is still a relation of its model", () => {
    const relation: Relation<Profile> = Profile.includes("author");
    const generic = <T extends Base>(r: Relation<T>): Relation<T> => r;
    expectTypeOf(generic(Profile.includes("author"))).toMatchTypeOf<Relation<Profile>>();
    let reassigned = Profile.all();
    reassigned = reassigned.includes("author");
    expectTypeOf(Profile.all().or(Profile.includes("author"))).toEqualTypeOf<Relation<Profile>>();
    expectTypeOf(Profile.includes("author").or(Profile.where({ bio: "hi" }))).toEqualTypeOf<
      Relation<Preloaded<Profile, "author">, false, Profile>
    >();
    expectTypeOf(Profile.includes("author").and(Profile.where({ bio: "hi" }))).toEqualTypeOf<
      Relation<Preloaded<Profile, "author">, false, Profile>
    >();
    const declared: Relation<Preloaded<Profile, "author">, false, Profile> = Profile.includes(
      "author",
    );
    void [relation, reassigned, declared];
  });

  it("named scope becomes a typed class method", () => {
    expectTypeOf(Post.published()).toMatchTypeOf<Relation<Post>>();
    expectTypeOf(Post.recent(7)).toEqualTypeOf<Relation<Post>>();
    // @ts-expect-error the scope takes a number of days
    Post.recent("7");
  });

  it("a scope that returns another model's relation answers that relation", async () => {
    expectTypeOf(Post.authors()).toEqualTypeOf<Relation<User>>();
    expectTypeOf(Post.all().authors()).toEqualTypeOf<Relation<User>>();
    expectTypeOf((await Post.authors())[0]!).toEqualTypeOf<User>();
    expectTypeOf(User.written()).toEqualTypeOf<Relation<Post>>();
    expectTypeOf(Post.maybeAuthors()).toEqualTypeOf<Relation<User> | Relation<Post>>();
    expectTypeOf(Post.drafts()).toEqualTypeOf<Relation<Post>>();
    expectTypeOf(Post.all().drafts()).toEqualTypeOf<Relation<Post>>();
  });

  it("an inherited scope answers the subclass's relation", async () => {
    expectTypeOf(Firm.ofFirstFirm()).toEqualTypeOf<Relation<Firm>>();
    expectTypeOf(Firm.all().ofFirstFirm()).toEqualTypeOf<Relation<Firm>>();
    expectTypeOf(Firm.ordered("desc").ofFirstFirm().ordered()).toEqualTypeOf<Relation<Firm>>();
    const proxy = null as unknown as CollectionProxy<Firm>;
    expectTypeOf(proxy.ofFirstFirm()).toEqualTypeOf<Relation<Firm>>();
    const association = null as unknown as AssociationProxy<Firm>;
    expectTypeOf(association.ofFirstFirm()).toEqualTypeOf<Relation<Firm>>();
    const preloaded = Firm.includes("firm").ofFirstFirm();
    expectTypeOf((await preloaded.firstBang()).firm!.name).toEqualTypeOf<string>();
    expectTypeOf(preloaded.new()).toEqualTypeOf<Firm>();
    expectTypeOf(Firm.newest()).toEqualTypeOf<Relation<Firm>>();
    expectTypeOf(SpecialCo.newest()).toEqualTypeOf<Relation<SpecialCo>>();
    expectTypeOf(Company.all().newest()).toEqualTypeOf<Relation<Company>>();
    // @ts-expect-error Label has no such scope
    Label.all().ordered();
  });

  it("an inherited enum scope and its negation answer the subclass's relation", () => {
    expectTypeOf(Firm.suspended()).toEqualTypeOf<Relation<Firm>>();
    expectTypeOf(Firm.notSuspended()).toEqualTypeOf<Relation<Firm>>();
    void [Firm, SpecialCo].map((klass) => [klass.newest(), klass.suspended()]);
    expectTypeOf(Firm.all().suspended()).toEqualTypeOf<Relation<Firm>>();
  });

  it("a scope on one of several relations answers the relation of their union", async () => {
    const relations = [Firm.all(), SpecialCo.all()].map((rel) => {
      void rel.suspended();
      return rel.newest();
    });
    expectTypeOf(await relations[0]!.firstBang()).toEqualTypeOf<Firm | SpecialCo>();
    const proxy = null as unknown as CollectionProxy<Firm> | CollectionProxy<SpecialCo>;
    expectTypeOf(await proxy.newest().firstBang()).toEqualTypeOf<Firm | SpecialCo>();
    const association = null as unknown as AssociationProxy<Firm> | AssociationProxy<SpecialCo>;
    expectTypeOf(await association.newest().firstBang()).toEqualTypeOf<Firm | SpecialCo>();
    // @ts-expect-error Label has no such scope
    void [Firm.all(), Label.all()].map((rel) => rel.newest());
  });

  it("an abstract model and its subclass compile", () => {
    expectTypeOf(new Company().constructor).toEqualTypeOf<typeof Company>();
    expectTypeOf(Company.ordered()).toEqualTypeOf<Relation<Company>>();
    expectTypeOf(AbstractCompany.ordered()).toEqualTypeOf<Relation<AbstractCompany>>();
    const record: AbstractCompany = new Company();
    expectTypeOf(record.constructor.sequence).toEqualTypeOf<string>();
    expectTypeOf(new record.constructor()).toEqualTypeOf<AbstractCompany>();
    expectTypeOf(SpecialCo.ordered()).toEqualTypeOf<Relation<SpecialCo>>();
    // @ts-expect-error an abstract class builds no record
    void new AbstractCompany();
  });

  it("the marker that names a model's class is not a member of its records", () => {
    // @ts-expect-error nothing defines it at run time
    void new UiAction()._isAUiAction;
  });

  it("a float attribute is a Float, which is not a JS number", () => {
    const e = new Event({});
    e.overloaded_float = 1.5;
    expectTypeOf(e.overloaded_float).toEqualTypeOf<Float>();
    expectTypeOf(Number(e.overloaded_float)).toBeNumber();
    // @ts-expect-error a boxed Float is never === a number
    void (e.overloaded_float === 90);
  });

  it("a relation answers its model's own class methods", () => {
    expectTypeOf(UiAction.ofKind("click").newestFirst()).toEqualTypeOf<Relation<UiAction>>();
    expectTypeOf(UiAction.where({ id: 1 }).newestFirst().ofKind("click")).toEqualTypeOf<
      Relation<UiAction>
    >();
    expectTypeOf(UiAction.newestFirst().latestOfKind("click")).toEqualTypeOf<Relation<UiAction>>();
    expectTypeOf(UiAction.ofKind("click").latest()).toEqualTypeOf<Promise<UiAction | null>>();
    expectTypeOf(Archive.all().newestFirst()).toEqualTypeOf<Relation<UiAction>>();
    expectTypeOf(Notice.all().newestFirst()).toEqualTypeOf<Relation<Notice>>();
    const proxy = null as unknown as CollectionProxy<UiAction>;
    expectTypeOf(proxy.newestFirst()).toEqualTypeOf<Relation<UiAction>>();
    expectTypeOf(UiAction.all().reset()).toEqualTypeOf<Relation<UiAction>>();

    expectTypeOf(Person.all().search("a")).toEqualTypeOf<Relation<Person>>();
    expectTypeOf(Topic.all().search("a")).toEqualTypeOf<Relation<Topic>>();
    expectTypeOf(Label.all().search("a")).toEqualTypeOf<Relation<Label>>();

    expectTypeOf(Archive.all().sorted("asc")).toEqualTypeOf<Relation<Archive>>();
    expectTypeOf(Archive.where({ id: 1 }).sorted().explained()).toEqualTypeOf<Relation<Archive>>();
    expectTypeOf(Archive.all().keyed("kind")).toEqualTypeOf<[Archive, "kind"]>();
    expectTypeOf(Archive.all().built("click")).toEqualTypeOf<Relation<Archive>>();
    expectTypeOf(Archive.all().recent()).toEqualTypeOf<Relation<Archive>>();
    expectTypeOf(Post.all().recent(7)).toEqualTypeOf<Relation<Post>>();
    expectTypeOf(Archive.all().blueprint()).toExtend<Archive>();
    expectTypeOf(Archive.all().either()).toEqualTypeOf<Archive>();
    expectTypeOf(Archive.all().either("a")).toEqualTypeOf<string>();
    expectTypeOf(Archive.all().latest()).toEqualTypeOf<Promise<Archive>>();
    expectTypeOf(UiAction.all().parse("a")).toEqualTypeOf<string>();
    expectTypeOf(UiAction.all().parse(1)).toEqualTypeOf<number>();

    // @ts-expect-error the kind is a string
    UiAction.newestFirst().ofKind(1);
    // @ts-expect-error a private class method is not public_send-able
    UiAction.newestFirst().hidden();
    // @ts-expect-error Task has no such class method
    Task.all().newestFirst();
  });

  it("Base.enum produces predicates, persisting bangs, scopes, and not* scopes", () => {
    const t = new Task({ status: 0 });
    expectTypeOf(t.isLow()).toBeBoolean();
    expectTypeOf(t.lowBang).toEqualTypeOf<() => Promise<true | undefined>>();
    expectTypeOf(Task.low()).toMatchTypeOf<Relation<Task>>();
    expectTypeOf(Task.notLow()).toMatchTypeOf<Relation<Task>>();
  });

  it("Temporal attribute types: datetime → Instant | PlainDateTime, date → PlainDate, time → Instant | TimeWithZone", () => {
    const e = new Event({});
    expectTypeOf(e.starts_at).toEqualTypeOf<
      import("@blazetrails/activesupport").TimeWithZone | import("@blazetrails/date").Time
    >();
    expectTypeOf(e.starts_on).toEqualTypeOf<Temporal.PlainDate>();
    expectTypeOf(e.duration).toEqualTypeOf<
      import("@blazetrails/activesupport").TimeWithZone | import("@blazetrails/date").Time
    >();
  });

  it("order takes SQLite's rowid, which no schema lists, and refuses a misspelled column", () => {
    expectTypeOf(StoryDep.all().order({ rowid: "asc" })).toEqualTypeOf<Relation<StoryDep>>();
    expectTypeOf(StoryDep.order({ rowid: "desc", id: "asc" })).toEqualTypeOf<Relation<StoryDep>>();
    // @ts-expect-error misspelled
    void StoryDep.all().order({ storyid: "asc" });
    // @ts-expect-error misspelled
    void StoryDep.order({ row_id: "asc" });
  });
});

describe("generated attribute accessors", () => {
  it("the reader returns the cast value while the writer takes the raw one", () => {
    const e = new Event({});
    e.starts_at = "2008-01-01 00:00:00";
    expectTypeOf(e.starts_at).toEqualTypeOf<
      import("@blazetrails/activesupport").TimeWithZone | import("@blazetrails/date").Time
    >();

    e.overloaded_float = "1.1";
    expectTypeOf(e.overloaded_float).toEqualTypeOf<Float>();
  });
});

describe("undefined attribute reads", () => {
  it("reading a name the model never declared is a compile error", () => {
    const u = new User({ name: "dean" });
    // @ts-expect-error `mumbo` is not an attribute of User; Ruby's method_missing raises NoMethodError at run time, TypeScript refuses the read at build time.
    expectTypeOf(u.mumbo);

    // @ts-expect-error the write half is refused for the same reason.
    u.mumbo = 1;
  });
});
