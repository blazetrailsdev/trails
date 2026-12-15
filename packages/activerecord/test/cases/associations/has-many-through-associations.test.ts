import { DescendantsTracker } from "@blazetrails/activesupport";
import type { CollectionAssociation } from "../../../lib/associations/collection-association.js";
import type { AssociationProxy } from "../../../lib/associations/collection-proxy.js";
import { describe, it, expect, beforeEach, vi } from "vitest";
import "../../models/dats.js";
import {
  assertDeprecatedAssociation,
  assertNotDeprecatedAssociation,
  contextForMethod,
  contextForThrough,
} from "../../support/deprecated-associations-test-helpers.js";
import { DATSAuthor } from "../../models/dats/author.js";
import { DATSPost } from "../../models/dats/post.js";
import { constSet } from "@blazetrails/ruby-compat/include";
import { Marshal } from "@blazetrails/ruby-compat/marshal";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Base, RecordInvalid, RecordNotFound, RecordNotSaved } from "../../../lib/index.js";
import { fixtures } from "../../support/use-fixtures.js";
import { assertDeprecated } from "@blazetrails/activesupport/testing/deprecation";
import {
  assertDifference,
  assertEmpty,
  assertIncludes,
  assertNotEmpty,
  assertNoDifference,
  assertNothingRaised,
  assertRaises,
} from "@blazetrails/activesupport/testing/assertions";
import { assertNotCalled } from "@blazetrails/activesupport/testing/method-call-assertions";
import { assertQueriesCount, assertNoQueries } from "../../../lib/testing/query-assertions.js";
import { HasManyThroughCantAssociateThroughHasOneOrManyReflection } from "../../../lib/associations/errors.js";
import { AssociationTypeMismatch } from "../../../lib/errors.js";
import { deprecator } from "../../../lib/deprecator.js";
import { Preloader } from "../../../lib/associations/preloader.js";

import {
  Author,
  AuthorFavorite,
  AuthorAddress,
  AuthorFavoriteWithScope,
} from "../../models/author.js";
import "../../models/enrollment.js";
import "../../models/program-offering.js";
import { Program } from "../../models/program.js";
import {
  Post,
  FirstPost,
  TaggedPost,
  CategoryPost,
  PostWithWhereDefaultScope,
} from "../../models/post.js";
import {
  Comment,
  VerySpecialComment,
  CommentOnPostWithWhereDefaultScope,
} from "../../models/comment.js";
import { Tag, OrderedTag } from "../../models/tag.js";
import { Tagging, IndestructibleTagging } from "../../models/tagging.js";
import {
  Person,
  PersonWithDependentDestroyJobs,
  PersonWithDependentDeleteAllJobs,
  PersonWithDependentNullifyJobs,
} from "../../models/person.js";
import { Reader, LazyReader, SecureReader } from "../../models/reader.js";
import { Book, PublishedBook } from "../../models/book.js";
import { Subscriber } from "../../models/subscriber.js";
import { Subscription } from "../../models/subscription.js";
import { Category, SpecialCategory } from "../../models/category.js";
import { Categorization, SpecialCategorization } from "../../models/categorization.js";
import { Company, Firm } from "../../models/company.js";
import {
  Developer,
  SpecialDeveloper,
  DeveloperWithIncorrectlyOrderedHasManyThrough,
  AuditLog,
  AuditLogRequired,
} from "../../models/developer.js";
import { Human } from "../../models/human.js";
import { Contract, SpecialContract } from "../../models/contract.js";
import { Member } from "../../models/member.js";
import {
  Membership,
  CurrentMembership,
  SuperMembership,
  TenantMembership,
} from "../../models/membership.js";
import { Club, SuperClub } from "../../models/club.js";
import { Organization } from "../../models/organization.js";
import { Owner } from "../../models/owner.js";
import { Pet } from "../../models/pet.js";
import { Toy } from "../../models/toy.js";
import { PetTreasure } from "../../models/pet-treasure.js";
import { Treasure } from "../../models/treasure.js";
import { Job } from "../../models/job.js";
import { Reference } from "../../models/reference.js";
import { Essay } from "../../models/essay.js";
import { Zine } from "../../models/zine.js";
import { Interest } from "../../models/interest.js";
import { Seminar } from "../../models/seminar.js";
import { Session } from "../../models/session.js";
import { Section } from "../../models/section.js";
import { User } from "../../models/user.js";
import { Family } from "../../models/family.js";
import { FamilyTree } from "../../models/family-tree.js";
import { ShardedBlogPost } from "../../models/sharded/blog-post.js";
import { ShardedTag } from "../../models/sharded/tag.js";
import { ShardedBlogPostTag } from "../../models/sharded/blog-post-tag.js";
import { CpkOrder, CpkOrderTag } from "../../models/cpk.js";
import { PersonalLegacyThing } from "../../models/personal-legacy-thing.js";

describe("HasManyThroughAssociationsTest", () => {
  const {
    self,
    posts,
    readers,
    people,
    comments,
    authors,
    categories,
    taggings,
    tags,
    owners,
    pets,
    toys,
    jobs,
    references,
    companies,
    books,
    subscribers,
    subscriptions,
    developers,
    categorizations,
    essays,
    categoriesPosts,
    clubs,
    memberships,
    members,
    authorAddresses,
    authorFavorites,
    shardedBlogPosts,
    shardedTags,
    shardedBlogPostsTags,
    cpkTags,
    cpkOrders,
    cpkOrderTags,
    organizations,
  } = fixtures([
    "posts",
    "readers",
    "people",
    "comments",
    "authors",
    "categories",
    "taggings",
    "tags",
    "owners",
    "pets",
    "toys",
    "jobs",
    "references",
    "companies",
    "books",
    "subscribers",
    "subscriptions",
    "developers",
    "categorizations",
    "essays",
    "categoriesPosts",
    "clubs",
    "memberships",
    "members",
    "authorAddresses",
    "authorFavorites",
    "shardedBlogPosts",
    "shardedTags",
    "shardedBlogPostsTags",
    "cpkTags",
    "cpkOrders",
    "cpkOrderTags",
    "organizations",
  ]);

  constSet(TopLevel, "Tag", Tag);
  constSet(TopLevel, "OrderedTag", OrderedTag);
  constSet(TopLevel, "Tagging", Tagging);
  constSet(TopLevel, "IndestructibleTagging", IndestructibleTagging);
  constSet(TopLevel, "Comment", Comment);
  constSet(TopLevel, "VerySpecialComment", VerySpecialComment);
  constSet(TopLevel, "Category", Category);
  constSet(TopLevel, "SpecialCategory", SpecialCategory);
  constSet(TopLevel, "Categorization", Categorization);
  constSet(TopLevel, "Post", Post);
  constSet(TopLevel, "FirstPost", FirstPost);
  constSet(TopLevel, "TaggedPost", TaggedPost);
  constSet(TopLevel, "CategoryPost", CategoryPost);
  constSet(TopLevel, "Author", Author);
  constSet(TopLevel, "AuthorFavorite", AuthorFavorite);
  constSet(TopLevel, "AuthorFavoriteWithScope", AuthorFavoriteWithScope);
  constSet(TopLevel, "AuthorAddress", AuthorAddress);
  constSet(TopLevel, "Person", Person);
  constSet(TopLevel, "PersonWithDependentDestroyJobs", PersonWithDependentDestroyJobs);
  constSet(TopLevel, "PersonWithDependentDeleteAllJobs", PersonWithDependentDeleteAllJobs);
  constSet(TopLevel, "PersonWithDependentNullifyJobs", PersonWithDependentNullifyJobs);
  constSet(TopLevel, "PersonalLegacyThing", PersonalLegacyThing);
  constSet(TopLevel, "Reader", Reader);
  constSet(TopLevel, "LazyReader", LazyReader);
  constSet(TopLevel, "SecureReader", SecureReader);
  constSet(TopLevel, "Book", Book);
  constSet(TopLevel, "PublishedBook", PublishedBook);
  constSet(TopLevel, "Subscriber", Subscriber);
  constSet(TopLevel, "Subscription", Subscription);
  constSet(TopLevel, "Company", Company);
  constSet(TopLevel, "Firm", Firm);
  constSet(TopLevel, "Developer", Developer);
  constSet(TopLevel, "SpecialDeveloper", SpecialDeveloper);
  constSet(
    TopLevel,
    "DeveloperWithIncorrectlyOrderedHasManyThrough",
    DeveloperWithIncorrectlyOrderedHasManyThrough,
  );
  constSet(TopLevel, "AuditLog", AuditLog);
  constSet(TopLevel, "AuditLogRequired", AuditLogRequired);
  constSet(TopLevel, "Human", Human);
  constSet(TopLevel, "Contract", Contract);
  constSet(TopLevel, "SpecialContract", SpecialContract);
  constSet(TopLevel, "Member", Member);
  constSet(TopLevel, "Membership", Membership);
  constSet(TopLevel, "CurrentMembership", CurrentMembership);
  constSet(TopLevel, "SuperMembership", SuperMembership);
  constSet(TopLevel, "TenantMembership", TenantMembership);
  constSet(TopLevel, "Club", Club);
  constSet(TopLevel, "SuperClub", SuperClub);
  constSet(TopLevel, "Organization", Organization);
  constSet(TopLevel, "Owner", Owner);
  constSet(TopLevel, "Pet", Pet);
  constSet(TopLevel, "Toy", Toy);
  constSet(TopLevel, "PetTreasure", PetTreasure);
  constSet(TopLevel, "Treasure", Treasure);
  constSet(TopLevel, "Job", Job);
  constSet(TopLevel, "Reference", Reference);
  constSet(TopLevel, "Essay", Essay);
  constSet(TopLevel, "Zine", Zine);
  constSet(TopLevel, "Interest", Interest);
  constSet(TopLevel, "Seminar", Seminar);
  constSet(TopLevel, "Session", Session);
  constSet(TopLevel, "Section", Section);
  constSet(TopLevel, "User", User);
  constSet(TopLevel, "Family", Family);
  constSet(TopLevel, "FamilyTree", FamilyTree);
  constSet(TopLevel, "SpecialCategorization", SpecialCategorization);

  beforeEach(async () => {
    await Person.create({ first_name: "gummy" });
    await Reader.create({ person_id: 0, post_id: 0 });
  });

  it("has many through create record", async () => {
    const book = await Book.find(books("awdr").id);
    expect(await (book as any).subscribers.createBang({ nick: "bob" })).toBeTruthy();
  });

  it("marshal dump", async () => {
    const preloaded = await Post.includes(":firstBlueTags").first();
    expect((Marshal.load(Marshal.dump(preloaded)) as Post).equals(preloaded)).toBe(true);
  });

  it("through association with joins", async () => {
    const mary = await Author.find(authors("mary").id);
    const eagerOtherComment = await Comment.find(comments("eager_other_comment1").id);
    const result = await (mary as any).comments.merge(Post.joins(":comments")).toArray();
    expect(result).toEqual([eagerOtherComment]);
  });

  it("through association with left joins", async () => {
    const mary = await Author.find(authors("mary").id);
    const eagerOtherComment = await Comment.find(comments("eager_other_comment1").id);
    const result = await (mary as any).comments.merge(Post.leftOuterJoins(":comments")).toArray();
    expect(result).toEqual([eagerOtherComment]);
  });

  it("through association with through scope and nested where", async () => {
    const company = await Company.create({ name: "special" });
    const developer = await SpecialDeveloper.create({});
    await SpecialContract.create({
      company: company,
      specialDeveloper: developer,
    });
    const result = await (company as any).specialDevelopers
      .where()
      .not({ "contracts.id": null })
      .toArray();
    expect(result).toEqual([developer]);
  });

  it("preload with nested association", async () => {
    const postList = await Post.where({ id: [authors("david").id, authors("mary").id] })
      .preload(":author", ":authorFavoritesWithScope")
      .order("id");

    await assertNoQueries(async () => {
      postList.forEach((p: any) => p.author);
      postList.forEach((p: any) => p.authorFavoritesWithScope);
      expect(await (postList[0] as any).authorFavoritesWithScope.length()).toEqual(1);
    });
  });

  it("preload sti rhs class", async () => {
    const developers = await Developer.includes(":firms").all();
    await assertNoQueries(async () => {
      developers.forEach((d: any) => d.firms);
    });
  });

  it("preload sti middle relation", async () => {
    const club = await Club.create({ name: "Aaron cool banana club" });
    const member1 = await Member.create({ name: "Aaron" });
    const member2 = await Member.create({ name: "Cat" });
    await SuperMembership.create({ club_id: club.id, member_id: member1.id });
    await CurrentMembership.create({ club_id: club.id, member_id: member2.id });

    const club1 = await Club.includes(":members").findBy({ id: club.id });
    const clubMembers = ((club1 as any).members as any[]).sort(
      (a: any, b: any) => Number(a.id) - Number(b.id),
    );
    const expected = [member1, member2].sort((a, b) => Number(a.id) - Number(b.id));
    expect(clubMembers).toEqual(expected);
  });

  it("preload multiple instances of the same record", async () => {
    const club = await Club.createBang({ name: "Aaron cool banana club" });
    await Membership.createBang({
      club_id: club.id,
      member_id: (await Member.createBang({ name: "Aaron" })).id,
    });
    await Membership.createBang({
      club_id: club.id,
      member_id: (await Member.createBang({ name: "Bob" })).id,
    });

    const preloadedClubs = await Club.joins(":memberships").preload(":membership");
    await assertNoQueries(async () => {
      preloadedClubs.forEach((c: any) => c.membership);
    });
  });

  it("ordered has many through", async () => {
    class PersonPrime extends Base {
      declare readers: AssociationProxy<Reader>;
      declare posts: AssociationProxy<Post>;

      static {
        this._tableName = "people";
        this.hasMany("readers", { foreignKey: "person_id" });
        this.hasMany(
          "posts",
          function (this: any) {
            return this.order("posts.id DESC");
          },
          {
            through: "readers",
            className: "Post",
          },
        );
      }
    }
    constSet(TopLevel, "PersonPrime", PersonPrime);
    DescendantsTracker.registerSubclass(Base, PersonPrime);

    const posts = await (PersonPrime as any)
      .includes(":posts")
      .first()
      .then((p: any) => p.posts);
    expect(posts.length).toBeGreaterThan(1);
    for (let i = 0; i < posts.length - 1; i++) {
      expect(posts[i].id).toBeGreaterThan(posts[i + 1].id);
    }
  });

  it("singleton has many through", async () => {
    const anonbook = await Book.first();
    const namebook = await Book.find((anonbook as any).id);

    const anonSubscribers = await (anonbook as any).subscribers.toArray();
    expect(anonSubscribers.length).toBeGreaterThan(0);
    for (const s of anonSubscribers) {
      expect(s).toBeInstanceOf(Subscriber);
    }
    const nameSubscribers = await (namebook as any).subscribers.toArray();
    expect(nameSubscribers.map((s: any) => s.id).sort()).toEqual(
      anonSubscribers.map((s: any) => s.id).sort(),
    );
  });

  it("no pk join table append", async () => {
    class NoPkLesson extends Base {
      declare name: string | null;
      declare lessonStudents: AssociationProxy<NoPkLessonStudent>;
      declare students: AssociationProxy<Base>;

      static {
        this._tableName = "lessons";
        this.attribute("name", "string");
        this.hasMany("lessonStudents", { className: "NoPkLessonStudent", foreignKey: "lesson_id" });
        this.hasMany("students", { through: "lessonStudents", className: "NoPkStudent" });
      }
    }
    // eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
    class NoPkLessonStudent extends Base {
      declare lesson_id: bigint | null;
      declare student_id: bigint | null;

      static {
        this._tableName = "lessons_students";
        this.attribute("lesson_id", "big_integer");
        this.attribute("student_id", "big_integer");
        this.belongsTo("student", { className: "NoPkStudent", foreignKey: "student_id" });
      }
    }
    // eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
    interface NoPkLessonStudent {
      get student(): NoPkStudent | null | Promise<NoPkStudent | null>;
      set student(value: NoPkStudent | null);
    }
    class NoPkStudent extends Base {
      declare name: string | null;

      static {
        this._tableName = "students";
        this.attribute("name", "string");
      }
    }
    constSet(TopLevel, "NoPkLesson", NoPkLesson);
    DescendantsTracker.registerSubclass(Base, NoPkLesson);
    constSet(TopLevel, "NoPkLessonStudent", NoPkLessonStudent);
    DescendantsTracker.registerSubclass(Base, NoPkLessonStudent);
    constSet(TopLevel, "NoPkStudent", NoPkStudent);
    DescendantsTracker.registerSubclass(Base, NoPkStudent);

    const sicp = new NoPkLesson({ name: "SICP" });
    const ben = new NoPkStudent({ name: "Ben Bitdiddle" });
    await (sicp as any).students.push(ben);
    expect(await sicp.saveBang()).toBeTruthy();
  });

  it("no pk join table delete", async () => {
    class NoPkDelLesson extends Base {
      declare name: string | null;
      declare lessonStudents: AssociationProxy<NoPkDelLessonStudent>;
      declare students: AssociationProxy<Base>;

      static {
        this._tableName = "lessons";
        this.attribute("name", "string");
        this.hasMany("lessonStudents", {
          className: "NoPkDelLessonStudent",
          foreignKey: "lesson_id",
        });
        this.hasMany("students", { through: "lessonStudents", className: "NoPkDelStudent" });
      }
    }
    // eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
    class NoPkDelLessonStudent extends Base {
      declare lesson_id: bigint | null;
      declare student_id: bigint | null;

      static {
        this._tableName = "lessons_students";
        this.attribute("lesson_id", "big_integer");
        this.attribute("student_id", "big_integer");
        this.belongsTo("student", { className: "NoPkDelStudent", foreignKey: "student_id" });
      }
    }
    // eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
    interface NoPkDelLessonStudent {
      get student(): NoPkDelStudent | null | Promise<NoPkDelStudent | null>;
      set student(value: NoPkDelStudent | null);
    }
    class NoPkDelStudent extends Base {
      declare name: string | null;

      static {
        this._tableName = "students";
        this.attribute("name", "string");
      }
    }
    constSet(TopLevel, "NoPkDelLesson", NoPkDelLesson);
    DescendantsTracker.registerSubclass(Base, NoPkDelLesson);
    constSet(TopLevel, "NoPkDelLessonStudent", NoPkDelLessonStudent);
    DescendantsTracker.registerSubclass(Base, NoPkDelLessonStudent);
    constSet(TopLevel, "NoPkDelStudent", NoPkDelStudent);
    DescendantsTracker.registerSubclass(Base, NoPkDelStudent);

    const sicp = new NoPkDelLesson({ name: "SICP" });
    const ben = new NoPkDelStudent({ name: "Ben Bitdiddle" });
    const louis = new NoPkDelStudent({ name: "Louis Reasoner" });
    await (sicp as any).students.push(ben);
    await (sicp as any).students.push(louis);
    expect(await sicp.saveBang()).toBeTruthy();

    await (sicp as any).students.reload();
    expect(await NoPkDelLessonStudent.count()).toBeGreaterThanOrEqual(2);
    await assertNoDifference(
      async () => Number(await NoPkDelStudent.count()),
      null,
      async () => {
        await assertDifference(
          async () => Number(await NoPkDelLessonStudent.count()),
          -2,
          null,
          async () => {
            await (sicp as any).students.destroy(...(await NoPkDelStudent.all()));
          },
        );
      },
    );
  });

  it("no pk join model callbacks", async () => {
    class NoPkCbLesson extends Base {
      declare name: string | null;
      declare lessonStudents: AssociationProxy<NoPkCbLessonStudent>;
      declare students: AssociationProxy<Base>;

      static {
        this._tableName = "lessons";
        this.attribute("name", "string");
        this.hasMany("lessonStudents", {
          className: "NoPkCbLessonStudent",
          foreignKey: "lesson_id",
        });
        this.hasMany("students", { through: "lessonStudents", className: "NoPkCbStudent" });
      }
    }
    let afterDestroyCalled = false;
    // eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
    class NoPkCbLessonStudent extends Base {
      declare lesson_id: bigint | null;
      declare student_id: bigint | null;

      static {
        this._tableName = "lessons_students";
        this.attribute("lesson_id", "big_integer");
        this.attribute("student_id", "big_integer");
        this.belongsTo("student", { className: "NoPkCbStudent", foreignKey: "student_id" });
        (this as any).afterDestroy(() => {
          afterDestroyCalled = true;
        });
      }
    }
    // eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
    interface NoPkCbLessonStudent {
      get student(): NoPkCbStudent | null | Promise<NoPkCbStudent | null>;
      set student(value: NoPkCbStudent | null);
    }
    class NoPkCbStudent extends Base {
      declare name: string | null;

      static {
        this._tableName = "students";
        this.attribute("name", "string");
      }
    }
    constSet(TopLevel, "NoPkCbLesson", NoPkCbLesson);
    DescendantsTracker.registerSubclass(Base, NoPkCbLesson);
    constSet(TopLevel, "NoPkCbLessonStudent", NoPkCbLessonStudent);
    DescendantsTracker.registerSubclass(Base, NoPkCbLessonStudent);
    constSet(TopLevel, "NoPkCbStudent", NoPkCbStudent);
    DescendantsTracker.registerSubclass(Base, NoPkCbStudent);

    const sicp = new NoPkCbLesson({ name: "SICP" });
    const ben = new NoPkCbStudent({ name: "Ben Bitdiddle" });
    await (sicp as any).students.push(ben);
    expect(await sicp.saveBang()).toBeTruthy();

    await (sicp as any).students.reload();
    const allStudents = await NoPkCbStudent.all();
    await (sicp as any).students.destroy(...allStudents);
    expect(afterDestroyCalled).toBeTruthy();
  });

  it("pk is not required for join", async () => {
    const post = await Post.includes(":scategories").first();
    const post2 = await Post.includes(":categories").first();
    const sCategories = await (post as any).scategories.toArray();
    const categories2 = await (post2 as any).categories.toArray();
    expect(sCategories.length).toBeGreaterThan(0);
    const sorted1 = [...sCategories].sort((a: any, b: any) => Number(a.id) - Number(b.id));
    const sorted2 = [...categories2].sort((a: any, b: any) => Number(a.id) - Number(b.id));
    expect(sorted1).toEqual(sorted2);
  });

  it("include?", async () => {
    const person = new Person();
    const post = new Post();
    await (person as any).posts.push(post);
    const personPosts = await (person as any).posts.toArray();
    expect(personPosts).toContainEqual(post);
  });

  it("associate existing", async () => {
    const post = await Post.find(posts("thinking").id);
    const person = await Person.find(people("david").id);

    await assertQueriesCount(3, async () => {
      await (post as any).people.push(person);
    });

    await assertQueriesCount(1, async () => {
      expect(await (post as any).people.toArray()).toContainEqual(person);
    });

    await post.reload();
    expect(await (await (post as any).people.reload()).toArray()).toContainEqual(person);
  });

  it("delete all for with dependent option destroy", async () => {
    const person = await Person.find(people("david").id);
    expect(await (person as any).jobsWithDependentDestroy.count()).toEqual(1);

    await assertNoDifference(
      async () => Number(await Job.count()),
      null,
      async () => {
        await assertDifference(
          async () => Number(await Reference.count()),
          -1,
          null,
          async () => {
            expect(await (await person.reload()).jobsWithDependentDestroy.deleteAll()).toEqual(1);
          },
        );
      },
    );
  });

  it("delete all for with dependent option nullify", async () => {
    const person = await Person.find(people("david").id);
    expect(await (person as any).jobsWithDependentNullify.count()).toEqual(1);

    await assertNoDifference(
      async () => Number(await Job.count()),
      null,
      async () => {
        await assertNoDifference(
          async () => Number(await Reference.count()),
          null,
          async () => {
            expect(await (await person.reload()).jobsWithDependentNullify.deleteAll()).toEqual(1);
          },
        );
      },
    );
  });

  it("delete all for with dependent option delete all", async () => {
    const person = await Person.find(people("david").id);
    expect(await (person as any).jobsWithDependentDeleteAll.count()).toEqual(1);

    await assertNoDifference(
      async () => Number(await Job.count()),
      null,
      async () => {
        await assertDifference(
          async () => Number(await Reference.count()),
          -1,
          null,
          async () => {
            expect(await (await person.reload()).jobsWithDependentDeleteAll.deleteAll()).toEqual(1);
          },
        );
      },
    );
  });

  it("delete all on association clears scope", async () => {
    const post = await Post.create({ title: "Rails 6", body: "" });
    const people2 = (post as any).people;
    await people2.create({ first_name: "Jeb" });
    await people2.deleteAll();
    expect(await people2.first()).toBeNull();
  });

  it("concat", async () => {
    const person = await Person.find(people("david").id);
    const post = await Post.find(posts("thinking").id);
    const result = await (post as any).people.concat([person]);
    expect(await (post as any).people.size()).toBe(1);
    expect(await (await (post as any).people.reload()).size()).toBe(1);
    expect(await (post as any).people.toArray()).toEqual(await result.toArray());
  });

  it("associate existing record twice should add to target twice", async () => {
    const post = await Post.find(posts("thinking").id);
    const person = await Person.find(people("david").id);

    await assertDifference(
      async () => (await (post as any).people.toArray()).length,
      2,
      null,
      async () => {
        await (post as any).people.push(person);
        await (post as any).people.push(person);
      },
    );
  });

  it("associate existing record twice should add records twice", async () => {
    const post = await Post.find(posts("thinking").id);
    const person = await Person.find(people("david").id);

    await assertDifference(
      async () => (post as any).people.count(),
      2,
      null,
      async () => {
        await (post as any).people.push(person);
        await (post as any).people.push(person);
      },
    );
  });

  it("add two instance and then deleting", async () => {
    const post = await Post.find(posts("thinking").id);
    const person = await Person.find(people("david").id);

    await (post as any).people.push(person);
    await (post as any).people.push(person);

    const counts = [
      () => (post as any).people.count(),
      async () => (await (post as any).people.toArray()).length,
      () => (post as any).readers.count(),
      async () => (await (post as any).readers.toArray()).length,
    ];
    await assertDifference(counts, -2, null, async () => {
      await (post as any).people.delete(person);
    });

    expect(await (post as any).people.reload()).not.toContainEqual(person);
  });

  it("associating new", async () => {
    await assertQueriesCount(1, async () => {
      await Post.find(posts("thinking").id);
    });
    const post = await Post.find(posts("thinking").id);
    let newPerson!: Person;

    await assertQueriesCount(0, async () => {
      newPerson = new Person({ first_name: "bob" });
    });

    await assertQueriesCount(4, async () => {
      await (post as any).people.push(newPerson);
    });

    await assertQueriesCount(1, async () => {
      expect(await (post as any).people.toArray()).toContainEqual(newPerson);
    });

    await post.reload();
    expect(await (await (post as any).people.reload()).toArray()).toContainEqual(newPerson);
  });

  it("associate new by building", async () => {
    await assertQueriesCount(1, async () => {
      await Post.find(posts("thinking").id);
    });
    const post = await Post.find(posts("thinking").id);

    await assertQueriesCount(0, async () => {
      (post as any).people.build({ first_name: "Bob" });
      (post as any).people.new({ first_name: "Ted" });
    });

    await assertQueriesCount(1, async () => {
      expect((await (post as any).people.toArray()).map((p: any) => p.first_name)).toContain("Bob");
      expect((await (post as any).people.toArray()).map((p: any) => p.first_name)).toContain("Ted");
    });

    await assertQueriesCount(7, async () => {
      (post as any).body = `${(post as any).body}-changed`;
      await post.save();
    });

    await post.reload();
    const names = (await (await (post as any).people.reload()).toArray()).map(
      (p: any) => p.first_name,
    );
    expect(names).toContain("Bob");
    expect(names).toContain("Ted");
  });

  it("build then save with has many inverse", async () => {
    const post = await Post.find(posts("thinking").id);
    const person = await (post as any).people.build({ first_name: "Bob" });
    await person.save();
    await post.reload();

    expect(await (post as any).people.toArray()).toContainEqual(person);
  });

  it("build then save with has one inverse", async () => {
    const post = await Post.find(posts("thinking").id);
    const person = await (post as any).singlePeople.build({ first_name: "Bob" });
    await person.save();
    await post.reload();

    expect(await (post as any).singlePeople.toArray()).toContainEqual(person);
  });

  it("build then remove then save", async () => {
    const post = await Post.find(posts("thinking").id);
    await (post as any).people.build({ first_name: "Bob" });
    const ted = await (post as any).people.build({ first_name: "Ted" });
    await (post as any).people.delete(ted);
    await post.save();
    await post.reload();

    const names = (await (post as any).people.toArray()).map((p: any) => p.first_name);
    expect(names).toEqual(["Bob"]);
  });

  it("both parent ids set when saving new", async () => {
    const post = new Post({ title: "Hello", body: "world" });
    const person = new Person({ first_name: "Sean" });

    await (post as any).association("people").writer([person]);
    await post.save();

    expect(post.id).toBeTruthy();
    expect(person.id).toBeTruthy();
    const reader = await (post as any).readers.first();
    expect(Number(reader.post_id)).toBe(Number(post.id));
    expect(Number(reader.person_id)).toBe(Number(person.id));
  });

  it("delete association", async () => {
    await assertQueriesCount(2, async () => {
      await Post.find(posts("welcome").id);
      await Person.find(people("michael").id);
    });
    const post = await Post.find(posts("welcome").id);
    const michael = await Person.find(people("michael").id);

    await assertQueriesCount(3, async () => {
      await (post as any).people.delete(michael);
    });

    await assertQueriesCount(1, async () => {
      assertEmpty(await (post as any).people.toArray());
    });

    await post.reload();
    assertEmpty((await (post as any).people.reload()).target);
  });

  it("destroy association", async () => {
    const post = await Post.find(posts("welcome").id);
    const michael = await Person.find(people("michael").id);
    await assertNoDifference(
      async () => Number(await Person.count()),
      null,
      async () => {
        await assertDifference(
          async () => Number(await Reader.count()),
          -1,
          null,
          async () => {
            await (post as any).people.destroy(michael);
          },
        );
      },
    );

    await post.reload();
    assertEmpty(await (post as any).people.toArray());
    assertEmpty((await (post as any).people.reload()).target);
  });

  it("destroy all", async () => {
    await assertNoDifference(
      async () => Number(await Person.count()),
      null,
      async () => {
        await assertDifference(
          async () => Number(await Reader.count()),
          -1,
          null,
          async () => {
            await ((await Post.find(posts("welcome").id)) as any).people.destroyAll();
          },
        );
      },
    );

    const post = await Post.find(posts("welcome").id);
    assertEmpty(await ((await post.reload()) as any).people.toArray());
    assertEmpty((await (post as any).people.reload()).target);
  });

  it("destroy all on composite primary key model", async () => {
    const tag = cpkTags("cpk_tag_loyal_customer");

    assertNotEmpty(await (tag as any).orders.toArray());

    await (tag as any).orders.destroyAll();
    assertEmpty(await (tag as any).orders.toArray());
    assertEmpty((await (tag as any).orders.reload()).target);
  });

  it("composite primary key join table", async () => {
    const order = await CpkOrder.create({ shop_id: 1, status: "open" });
    const tag = cpkTags("cpk_tag_loyal_customer");
    const orderTag = await CpkOrderTag.create({
      order_id: (order as any).id_value,
      tag_id: (tag as any).id,
      attached_by: "Nikita",
    });
    const loadedOrder = await (orderTag as any).association("order").loadTarget();
    expect(loadedOrder?.id_value).toBe((order as any).id_value);
    const loadedTag = await (orderTag as any).association("tag").loadTarget();
    expect(loadedTag).toEqual(tag as any);
    await (orderTag as any).update({ attached_reason: "This is our loyal customer" });
    const orderTags = await (order as any).orderTags.toArray();
    const found = orderTags.find((ot: any) => Number(ot.tag_id) === Number((tag as any).id));
    expect(found.attached_reason).toBe("This is our loyal customer");
  });

  it("destroy all on association clears scope", async () => {
    const post = await Post.create({ title: "Rails 6", body: "" });
    const ppl = (post as any).people;
    await ppl.create({ first_name: "Jeb" });
    await ppl.destroyAll();
    expect(await ppl.first()).toBeNull();
  });

  it("destroy on association clears scope", async () => {
    const post = await Post.create({ title: "Rails 6", body: "" });
    const ppl = (post as any).people;
    const person = await ppl.create({ first_name: "Jeb" });
    await ppl.destroy(person);
    expect(await ppl.first()).toBeNull();
  });

  it("delete on association clears scope", async () => {
    const post = await Post.create({ title: "Rails 6", body: "" });
    const ppl = (post as any).people;
    const person = await ppl.create({ first_name: "Jeb" });
    await ppl.delete(person);
    expect(await ppl.first()).toBeNull();
  });

  it("should raise exception for destroying mismatching records", async () => {
    const post = await Post.find(posts("welcome").id);
    const thinkingPost = await Post.find(posts("thinking").id);
    await assertNoDifference(
      [async () => Number(await Person.count()), async () => Number(await Reader.count())],
      null,
      async () => {
        await assertRaises([AssociationTypeMismatch], {}, () =>
          (post as any).people.destroy(thinkingPost),
        );
      },
    );
  });

  it("delete through belongs to with dependent nullify", async () => {
    Reference.makeComments = true;
    try {
      const person = await Person.find(people("michael").id);
      const job = await Job.find(jobs("magician").id);
      const reference = await Reference.where({ job_id: job.id, person_id: person.id }).first();

      await assertNoDifference(
        [async () => Number(await Job.count()), async () => Number(await Reference.count())],
        null,
        async () => {
          await assertDifference(
            () => (person as any).jobs.count(),
            -1,
            null,
            async () => {
              await (person as any).jobsWithDependentNullify.delete(job);
            },
          );
        },
      );

      expect((await (reference as any).reload()).job_id).toBeNull();
    } finally {
      Reference.makeComments = false;
    }
  });

  it("delete through belongs to with dependent delete all", async () => {
    Reference.makeComments = true;
    try {
      const person = await Person.find(people("michael").id);
      const job = await Job.find(jobs("magician").id);

      expect((await (person as any).jobs.count()) >= 2).toBeTruthy();

      await assertNoDifference(
        async () => Number(await Job.count()),
        null,
        async () => {
          await assertDifference(
            [() => (person as any).jobs.count(), async () => Number(await Reference.count())],
            -1,
            null,
            async () => {
              await (person as any).jobsWithDependentDeleteAll.delete(job);
            },
          );
        },
      );

      expect((await person.reload()).comments).toBeNull();
    } finally {
      Reference.makeComments = false;
    }
  });

  it("delete through belongs to with dependent destroy", async () => {
    Reference.makeComments = true;
    try {
      const person = await Person.find(people("michael").id);
      const job = await Job.find(jobs("magician").id);

      expect((await (person as any).jobs.count()) >= 2).toBeTruthy();

      await assertNoDifference(
        async () => Number(await Job.count()),
        null,
        async () => {
          await assertDifference(
            [() => (person as any).jobs.count(), async () => Number(await Reference.count())],
            -1,
            null,
            async () => {
              await (person as any).jobsWithDependentDestroy.delete(job);
            },
          );
        },
      );

      expect((await person.reload()).comments).toEqual("Reference destroyed");
    } finally {
      Reference.makeComments = false;
    }
  });

  it("belongs to with dependent destroy", async () => {
    const person = await PersonWithDependentDestroyJobs.find(1);

    await (person as any).references.createBang();

    const jobsCount = await (person as any).jobs.count();
    await assertNoDifference(
      async () => Number(await Job.count()),
      null,
      async () => {
        await assertDifference(
          async () => Number(await Reference.count()),
          -jobsCount,
          null,
          async () => {
            await person.destroy();
          },
        );
      },
    );
  });

  it("belongs to with dependent delete all", async () => {
    const person = await PersonWithDependentDeleteAllJobs.find(1);

    await (person as any).references.createBang();

    const jobsCount = await (person as any).jobs.count();
    await assertNoDifference(
      async () => Number(await Job.count()),
      null,
      async () => {
        await assertDifference(
          async () => Number(await Reference.count()),
          -jobsCount,
          null,
          async () => {
            await person.destroy();
          },
        );
      },
    );
  });

  it("belongs to with dependent nullify", async () => {
    const person = await PersonWithDependentNullifyJobs.find(1);

    const references = await (person as any).references.toArray();

    await assertNoDifference(
      [async () => Number(await Reference.count()), async () => Number(await Job.count())],
      null,
      async () => {
        await person.destroy();
      },
    );

    for (const reference of references) {
      expect((await reference.reload()).job_id).toBeNull();
    }
  });

  it("update counter caches on delete", async () => {
    const post = await Post.find(posts("welcome").id);
    const tag = await (post as any).tags.createBang({ name: "doomed" });

    await assertDifference(
      async () => ((await post.reload()) as any).tags_count,
      -1,
      null,
      async () => {
        await ((await Post.find(posts("welcome").id)) as any).tags.delete(tag);
      },
    );
  });

  it("update counter caches on delete with dependent destroy", async () => {
    const post = await Post.find(posts("welcome").id);
    const tag = await (post as any).tags.createBang({ name: "doomed" });
    await post.updateColumns({ tags_with_destroy_count: await (post as any).tags.count() });

    await assertDifference(
      async () => ((await post.reload()) as any).tags_with_destroy_count,
      -1,
      null,
      async () => {
        await ((await Post.find(posts("welcome").id)) as any).tagsWithDestroy.delete(tag);
      },
    );
  });

  it("update counter caches on delete with dependent nullify", async () => {
    const post = await Post.find(posts("welcome").id);
    const tag = await (post as any).tags.createBang({ name: "doomed" });
    await post.updateColumns({ tags_with_nullify_count: await (post as any).tags.count() });

    await assertNoDifference(
      async () => ((await post.reload()) as any).tags_count,
      null,
      async () => {
        await assertDifference(
          async () => ((await post.reload()) as any).tags_with_nullify_count,
          -1,
          null,
          async () => {
            await ((await Post.find(posts("welcome").id)) as any).tagsWithNullify.delete(tag);
          },
        );
      },
    );
  });

  it("update counter caches on replace association", async () => {
    const post = await Post.find(posts("welcome").id);
    const tag = await (post as any).tags.create({ name: "doomed" });
    await tag.taggedPosts.push(await Post.find(posts("thinking").id));

    await tag.taggedPosts.replace([]);
    await post.reload();

    expect(post.tags_count).toBe(await (post as any).taggings.count());
  });

  it("update counter caches on destroy", async () => {
    const post = await Post.find(posts("welcome").id);
    const tag = await (post as any).tags.createBang({ name: "doomed" });

    await assertDifference(
      async () => ((await post.reload()) as any).tags_count,
      -1,
      null,
      async () => {
        await tag.taggedPosts.destroy(post);
      },
    );
  });

  it("update counter caches on destroy with indestructible through record", async () => {
    const post = await Post.find(posts("welcome").id);
    const tag = await (post as any).indestructibleTags.createBang({ name: "doomed" });
    await post.updateColumns({
      indestructible_tags_count: await (post as any).indestructibleTags.count(),
    });

    await assertNoDifference(
      async () => ((await post.reload()) as any).indestructible_tags_count,
      null,
      async () => {
        await ((await Post.find(posts("welcome").id)) as any).indestructibleTags.destroy(tag);
      },
    );
  });

  it("replace association", async () => {
    await assertQueriesCount(4, async () => {
      const welcome = await Post.find(posts("welcome").id);
      await Person.find(people("david").id);
      await Person.find(people("michael").id);
      await (welcome as any).people.reload();
    });
    const post = await Post.find(posts("welcome").id);
    const david = await Person.find(people("david").id);
    const michael = await Person.find(people("michael").id);
    await (post as any).people.reload();

    await assertQueriesCount(4, async () => {
      await (post as any).association("people").writer([david]);
    });

    await assertNoQueries(async () => {
      expect((post as any).people.target).toContainEqual(david);
      expect((post as any).people.target).not.toContainEqual(michael);
    });

    await post.reload();
    expect((await (post as any).people.reload()).target).toContainEqual(david);
    expect((await (post as any).people.reload()).target).not.toContainEqual(michael);
  });

  it("replace association with duplicates", async () => {
    const post = await Post.find(posts("thinking").id);
    const person = await Person.find(people("david").id);

    await assertDifference(
      () => (post as any).people.count(),
      2,
      null,
      async () => {
        await (post as any).association("people").writer([person]);
        await (post as any).association("people").writer([person, person]);
      },
    );
  });

  it("replace order is preserved", async () => {
    const post = await Post.find(posts("welcome").id);
    const david = await Person.find(people("david").id);
    const michael = await Person.find(people("michael").id);

    await (post as any).people.clear();
    await (post as any).people.replace([david, michael]);
    const readers1 = await (post as any).readers.order("id").toArray();
    expect(readers1.map((r: any) => Number(r.person_id))).toEqual([
      Number(david.id),
      Number(michael.id),
    ]);

    await (post as any).people.clear();
    await (post as any).people.replace([michael, david]);
    const readers2 = await (post as any).readers.order("id").toArray();
    expect(readers2.map((r: any) => Number(r.person_id))).toEqual([
      Number(michael.id),
      Number(david.id),
    ]);
  });

  it("replace by id order is preserved", async () => {
    const post = await Post.find(posts("welcome").id);
    const david = await Person.find(people("david").id);
    const michael = await Person.find(people("michael").id);

    await (post as any).people.clear();
    await (post as any).people.replace([david, michael]);
    const readers1 = await (post as any).readers.order("id").toArray();
    expect(readers1.map((r: any) => Number(r.person_id))).toEqual([
      Number(david.id),
      Number(michael.id),
    ]);

    await (post as any).people.clear();
    await (post as any).people.replace([michael, david]);
    const readers2 = await (post as any).readers.order("id").toArray();
    expect(readers2.map((r: any) => Number(r.person_id))).toEqual([
      Number(michael.id),
      Number(david.id),
    ]);
  });

  it("associate with create", async () => {
    await assertQueriesCount(1, async () => {
      await Post.find(posts("thinking").id);
    });
    const post = await Post.find(posts("thinking").id);

    await assertQueriesCount(4, async () => {
      await (post as any).people.create({ first_name: "Jeb" });
    });

    await assertQueriesCount(1, async () => {
      expect((await (post as any).people.toArray()).map((p: any) => p.first_name)).toContain("Jeb");
    });

    await post.reload();
    expect(
      (await (await (post as any).people.reload()).toArray()).map((p: any) => p.first_name),
    ).toContain("Jeb");
  });

  it("through record is built when created with where", async () => {
    const post = await Post.find(posts("thinking").id);
    await assertDifference(
      () => (post as any).readers.count(),
      1,
      null,
      async () => {
        await (post as any).people
          .where({ readers: { skimmer: true } })
          .create({ first_name: "Jeb" });
      },
    );
    const reader = await (post as any).readers.last();
    expect(reader.skimmer).toEqual(true);
  });

  it("associate with create and no options", async () => {
    const post = await Post.find(posts("thinking").id);
    const countBefore = await (post as any).people.count();
    await (post as any).people.create({ first_name: "foo" });
    expect(await (post as any).people.count()).toBe(countBefore + 1);
  });

  it("associate with create with through having conditions", async () => {
    const post = await Post.find(posts("thinking").id);
    const countBefore = await (post as any).impatientPeople.count();
    await (post as any).impatientPeople.create({ first_name: "foo" });
    expect(await (post as any).impatientPeople.count()).toBe(countBefore + 1);
  });

  it("associate with create exclamation and no options", async () => {
    const post = await Post.find(posts("thinking").id);
    const countBefore = await (post as any).people.count();
    await (post as any).people.create({ first_name: "foo" });
    expect(await (post as any).people.count()).toBe(countBefore + 1);
  });

  it("create on new record", async () => {
    const p = new Post();

    let error = await assertRaises([RecordNotSaved], {}, () =>
      (p as any).people.create({ first_name: "mew" }),
    );
    expect(error.message).toEqual("You cannot call create unless the parent is saved");

    error = await assertRaises([RecordNotSaved], {}, () =>
      (p as any).people.createBang({ first_name: "snow" }),
    );
    expect(error.message).toEqual("You cannot call create unless the parent is saved");
  });

  it("associate with create and invalid options", async () => {
    const firm = await Company.find(companies("first_firm").id);
    await assertNoDifference(
      () => (firm as any).developers.count(),
      null,
      async () => {
        await assertNothingRaised(() => (firm as any).developers.create({ name: "0" }));
      },
    );
  });

  it("associate with create and valid options", async () => {
    const firm = await Company.find(companies("first_firm").id);
    await assertDifference(
      () => (firm as any).developers.count(),
      1,
      null,
      async () => {
        await (firm as any).developers.create({ name: "developer" });
      },
    );
  });

  it("associate with create bang and invalid options", async () => {
    const firm = await Company.find(companies("first_firm").id);
    await assertNoDifference(
      () => (firm as any).developers.count(),
      null,
      async () => {
        await assertRaises([RecordInvalid], {}, () =>
          (firm as any).developers.createBang({ name: "0" }),
        );
      },
    );
  });

  it("associate with create bang and valid options", async () => {
    const firm = await Company.find(companies("first_firm").id);
    await assertDifference(
      () => (firm as any).developers.count(),
      1,
      null,
      async () => {
        await (firm as any).developers.createBang({ name: "developer" });
      },
    );
  });

  it("push with invalid record", async () => {
    const firm = await Company.find(companies("first_firm").id);
    await expect((firm as any).developers.push(new Developer({ name: "0" }))).rejects.toThrow(
      RecordInvalid,
    );
  });

  it("push with invalid join record", async () => {
    (Contract as any).validate((r: any) => r.errors.add("base", "Invalid Contract"));
    try {
      const firm = await Company.find(companies("first_firm").id);
      const lifo = new Developer({ name: "lifo" });
      await assertRaises([RecordInvalid], {}, () =>
        assertDeprecated(deprecator(), () => (firm as any).developers.push(lifo)),
      );

      const lifo2 = await Developer.createBang({ name: "lifo" });
      await assertRaises([RecordInvalid], {}, () =>
        assertDeprecated(deprecator(), () => (firm as any).developers.push(lifo2)),
      );
    } finally {
      (Contract as any).clearValidatorsBang();
    }
  });

  it("clear associations", async () => {
    await assertQueriesCount(2, async () => {
      const welcome = await Post.find(posts("welcome").id);
      await (welcome as any).people.reload();
    });

    const post = await Post.find(posts("welcome").id);
    await (post as any).people.load();
    await assertQueriesCount(1, async () => {
      await (post as any).people.clear();
    });

    await assertNoQueries(async () => {
      assertEmpty((post as any).people.target);
    });

    await post.reload();
    assertEmpty((await (post as any).people.reload()).target);
  });

  it("association callback ordering", async () => {
    Post.resetLog();
    const log = Post.log();
    const post = await Post.find(posts("thinking").id);

    await (post as any).peopleWithCallbacks.push(await Person.find(people("michael").id));
    expect(log.slice(-2)).toEqual([
      ["added", "before", "Michael"],
      ["added", "after", "Michael"],
    ]);

    await (post as any).peopleWithCallbacks.push(
      await Person.find(people("david").id),
      await Person.createBang({ first_name: "Bob" }),
      new Person({ first_name: "Lary" }),
    );
    expect(log.slice(-6)).toEqual([
      ["added", "before", "David"],
      ["added", "after", "David"],
      ["added", "before", "Bob"],
      ["added", "after", "Bob"],
      ["added", "before", "Lary"],
      ["added", "after", "Lary"],
    ]);

    (post as any).peopleWithCallbacks.build({ first_name: "Ted" });
    expect(log.slice(-2)).toEqual([
      ["added", "before", "Ted"],
      ["added", "after", "Ted"],
    ]);

    await (post as any).peopleWithCallbacks.create({ first_name: "Sam" });
    expect(log.slice(-2)).toEqual([
      ["added", "before", "Sam"],
      ["added", "after", "Sam"],
    ]);

    await (post as any)
      .association("peopleWithCallbacks")
      .writer([
        await Person.find(people("michael").id),
        await Person.find(people("david").id),
        new Person({ first_name: "Julian" }),
        await Person.createBang({ first_name: "Roger" }),
      ]);
    expect(
      log
        .slice(-12, -4)
        .map((entry: any[]) => entry[entry.length - 1])
        .sort(),
    ).toEqual(["Bob", "Bob", "Lary", "Lary", "Sam", "Sam", "Ted", "Ted"]);
    expect(log.slice(-4)).toEqual([
      ["added", "before", "Julian"],
      ["added", "after", "Julian"],
      ["added", "before", "Roger"],
      ["added", "after", "Roger"],
    ]);

    (post as any).peopleWithCallbacks.build({}, (person: any) => {
      person.first_name = "Ted";
    });
    expect(log.slice(-2)).toEqual([
      ["added", "before", "Ted"],
      ["added", "after", "Ted"],
    ]);

    await (post as any).peopleWithCallbacks.create({}, (person: any) => {
      person.first_name = "Sam";
    });
    expect(log.slice(-2)).toEqual([
      ["added", "before", "Sam"],
      ["added", "after", "Sam"],
    ]);
  });

  it("dynamic find should respect association include", async () => {
    const person = await Person.find(1);
    const post = await (person as any).postsWithCommentsSortedByCommentId.findByTitle(
      "Welcome to the weblog",
    );
    expect(post).toBeTruthy();
  });

  it("count with include should alias join table", async () => {
    const michael = await Person.find(people("michael").id);
    expect(await (michael as any).posts.includes(":readers").count()).toBe(2);
  });

  it("inner join with quoted table name", async () => {
    const michael = await Person.find(people("michael").id);
    expect(await (michael as any).jobs.size()).toBe(2);
  });

  it("get ids", async () => {
    const michael = await Person.find(people("michael").id);
    const ids = await (michael as any).postIds;
    expect([...ids].map(Number).sort()).toEqual(
      [posts("welcome").id, posts("authorless").id].map(Number).sort(),
    );
  });

  it("get ids for has many through with conditions should not preload", async () => {
    const post = await Post.find(posts("welcome").id);
    await Tagging.createBang({
      taggable_type: "Post",
      taggable_id: post.id,
      tag_id: tags("misc").id,
    });
    await assertNotCalled(Preloader, "new", null, async () => {
      await (post as any).miscTagIds;
    });
  });

  it("get ids for loaded associations", async () => {
    const michael = await Person.find(people("michael").id);
    await (michael as any).posts.reload();
    await assertNoQueries(async () => {
      await (michael as any).postIds;
      await (michael as any).postIds;
    });
  });

  it("get ids for unloaded associations does not load them", async () => {
    const michael = await Person.find(people("michael").id);
    expect((michael as any).posts.loaded).toBeFalsy();
    expect([...(await (michael as any).postIds)].sort()).toEqual(
      [posts("welcome").id, posts("authorless").id].sort(),
    );
    expect((michael as any).posts.loaded).toBeFalsy();
  });

  it("association proxy transaction method starts transaction in association class", async () => {
    const post = await Post.first();
    const tagsSpy = vi.spyOn(Tag, "transaction");
    try {
      await (post as any).tags.transaction(async () => {});
      expect(tagsSpy).toHaveBeenCalledOnce();
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("has many through uses the through model to create transactions", async () => {
    const post = await Post.find(posts("thinking").id);
    const david = await Person.find(people("david").id);
    const michael = await Person.find(people("michael").id);

    const readerSpy = vi.spyOn(Reader, "transaction");
    try {
      await post.people.replace([david, michael]);
      expect(readerSpy).toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("has many association through a belongs to association where the association doesnt exist", async () => {
    const post = await Post.create({ title: "TITLE", body: "BODY" });
    expect(await (post as any).authorFavorites.toArray()).toEqual([]);
  });

  it("merge join association with has many through association proxy", async () => {
    const author = await Author.find(authors("mary").id);
    await assertNothingRaised(() => (author as any).comments.ratings().toSql());
  });

  it("has many association through a has many association with nonstandard primary keys", async () => {
    const blackbeard = await Owner.find(owners("blackbeard").id);
    expect(await (blackbeard as any).toys.count()).toBe(2);
  });

  it("find on has many association collection with include and conditions", async () => {
    const michael = await Person.find(people("michael").id);
    const postWithNoComments = await (michael as any).postsWithNoComments.first();
    expect(postWithNoComments).toEqual(posts("authorless"));
  });

  it("has many through has one reflection", async () => {
    const david = await Author.find(authors("david").id);
    const verySpecialComments = await (david as any).verySpecialComments.toArray();
    expect(verySpecialComments).toEqual([comments("eager_sti_on_associations_vs_comment")]);
  });

  it("modifying has many through has one reflection should raise", async () => {
    const david = await Author.find(authors("david").id);
    const blocks = [
      async () =>
        (david.association("verySpecialComments") as CollectionAssociation).reader.replace([
          await VerySpecialComment.createBang({ body: "Gorp!", post_id: 1011 }),
          await VerySpecialComment.createBang({ body: "Eep!", post_id: 1012 }),
        ]),
      async () =>
        (david as any).verySpecialComments.push(
          await VerySpecialComment.createBang({ body: "Hoohah!", post_id: 1013 }),
        ),
      async () =>
        (david as any).verySpecialComments.delete(await (david as any).verySpecialComments.first()),
    ];
    for (const block of blocks) {
      await assertRaises([HasManyThroughCantAssociateThroughHasOneOrManyReflection], {}, block);
    }
  });

  it("has many association through a belongs to association", async () => {
    const mary = await Author.find(authors("mary").id);
    const post = await Post.create({ author_id: mary.id, title: "TITLE", body: "BODY" });
    await (mary as any).authorFavorites.create({ favorite_author_id: 1 });
    await (mary as any).authorFavorites.create({ favorite_author_id: 2 });
    await (mary as any).authorFavorites.create({ favorite_author_id: 3 });
    const maryFavorites = await (mary as any).authorFavorites.toArray();
    const postFavorites = await (post as any).authorFavorites.toArray();
    expect(postFavorites).toEqual(maryFavorites);
  });

  it("has many association through a has many association to self", async () => {
    const susan = await Person.find(people("susan").id);
    const sarah = await Person.create({
      first_name: "Sarah",
      primary_contact_id: susan.id,
      gender: "F",
      number1_fan_id: 1,
    });
    const john = await Person.create({
      first_name: "John",
      primary_contact_id: sarah.id,
      gender: "M",
      number1_fan_id: 1,
    });
    const sarahAgents = await (sarah as any).agents.toArray();
    expect(sarahAgents).toEqual([john]);

    const susanAgentsOfAgents = (await (susan as any).agentsOfAgents.toArray())
      .map((a: any) => a.id)
      .sort();
    const susanAgents = await (susan as any).agents.toArray();
    const susanFlatNested = await Promise.all(
      susanAgents.map(async (a: any) => (await a.agents.toArray()).map((aa: any) => aa.id)),
    );
    const susanFlat = susanFlatNested.flat().sort();
    expect(susanAgentsOfAgents).toEqual(susanFlat);
  });

  it("associate existing with nonstandard primary key on belongs to", async () => {
    const mary = await Author.find(authors("mary").id);
    const general = await Category.find(categories("general").id);
    await Categorization.create({
      author_id: mary.id,
      named_category_name: (general as any).name,
    });
    expect(await (mary as any).namedCategories.first()).toEqual(general);
  });

  it("collection build with nonstandard primary key on belongs to", async () => {
    const author = await Author.find(authors("mary").id);
    const category = (author as any).namedCategories.build({ name: "Primary" });
    await author.save();
    expect(
      await Categorization.isExists({ author_id: author.id, named_category_name: category.name }),
    ).toBeTruthy();
    expect(await (author as any).namedCategories.reload()).toContainEqual(category);
  });

  it("collection create with nonstandard primary key on belongs to", async () => {
    const author = await Author.find(authors("mary").id);
    const category = await (author as any).namedCategories.create({ name: "Primary" });
    expect(
      await Categorization.isExists({ author_id: author.id, named_category_name: category.name }),
    ).toBeTruthy();
    expect(await (author as any).namedCategories.reload()).toContainEqual(category);
  });

  it("collection exists", async () => {
    const author = await Author.find(authors("mary").id);
    const category = await Category.createBang({ authorIds: [author.id], name: "Primary" });
    expect(await (category as any).authors.isExists({ id: author.id })).toBeTruthy();
    await category.reload();
    expect(await (category as any).authors.isExists({ id: author.id })).toBeTruthy();
  });

  it("collection delete with nonstandard primary key on belongs to", async () => {
    const author = await Author.find(authors("mary").id);
    const category = await (author as any).namedCategories.create({ name: "Primary" });
    await (author as any).namedCategories.delete(category);
    expect(
      await Categorization.isExists({ author_id: author.id, named_category_name: category.name }),
    ).toBeFalsy();
    assertEmpty((await (author as any).namedCategories.reload()).target);
  });

  it("collection singular ids getter with string primary keys", async () => {
    const book = await Book.find(books("awdr").id);
    const subIds = await (book as any).subscriberIds;
    expect(subIds.length).toBe(2);
    expect([...subIds].sort()).toEqual(
      [subscribers("first").nick, subscribers("second").nick].sort(),
    );
  });

  it("collection singular ids setter", async () => {
    const company = await Company.find(companies("rails_core").id);
    const dev = (await Developer.first())!;
    await (company as any).association("developers").idsWriter([dev.id as number]);
    const devs = await (company as any).developers.toArray();
    expect(devs).toEqual([dev]);
  });

  it("collection singular ids setter with required type cast", async () => {
    const company = await Company.find(companies("rails_core").id);
    const dev = (await Developer.first())!;
    await (company as any).association("developers").idsWriter([`${dev.id}`]);
    const devs = await (company as any).developers.toArray();
    expect(devs).toEqual([dev]);
  });

  it("collection singular ids setter with string primary keys", async () => {
    await assertNothingRaised(async () => {
      const book = await Book.find(books("awdr").id);
      await (book as any).association("subscribers").idsWriter([subscribers("second").nick]);
      expect(
        (await (await (book as any).subscribers.reload()).toArray()).map((s: any) => s.nick),
      ).toEqual([subscribers("second").nick]);

      await (book as any).association("subscribers").idsWriter([]);
      expect(await (await (book as any).subscribers.reload()).toArray()).toEqual([]);
    });
  });

  it("collection singular ids setter raises exception when invalid ids set", async () => {
    const company = await Company.find(companies("rails_core").id);
    const ids = [(await Developer.first())!.id as number, -9999];
    const e = await assertRaises([RecordNotFound], {}, () =>
      (company as any).association("developers").idsWriter(ids),
    );
    const msg = `Couldn't find all Developers with 'id': (${ids[0]}, -9999) (found 1 results, but was looking for 2). Couldn't find Developer with id -9999.`;
    expect(e.message).toEqual(msg);
  });

  it("collection singular ids through setter raises exception when invalid ids set", async () => {
    const author = await Author.find(authors("david").id);
    const ids = [(categories("general") as any).name, "Unknown"];
    const e = await assertRaises([RecordNotFound], {}, () =>
      (author as any).association("essayCategories").idsWriter(ids),
    );
    const msg = `Couldn't find all Categories with 'name': ("General", "Unknown") (found 1 results, but was looking for 2). Couldn't find Category with name "Unknown".`;
    expect(e.message).toEqual(msg);
  });

  it("build a model from hm through association with where clause", async () => {
    const book = await Book.find(books("awdr").id);
    await assertNothingRaised(() => (book as any).subscribers.where({ nick: "marklazz" }).build());
  });

  it("attributes are being set when initialized from hm through association with where clause", async () => {
    const book = await Book.find(books("awdr").id);
    const newSubscriber = await (book as any).subscribers.where({ nick: "marklazz" }).build();
    expect(newSubscriber.nick).toBe("marklazz");
  });

  it("attributes are being set when initialized from hm through association with multiple where clauses", async () => {
    const book = await Book.find(books("awdr").id);
    const newSubscriber = await (book as any).subscribers
      .where({ nick: "marklazz" })
      .where({ name: "Marcelo Giorgi" })
      .build();
    expect(newSubscriber.nick).toBe("marklazz");
    expect(newSubscriber.name).toBe("Marcelo Giorgi");
  });

  it("include method in association through should return true for instance added with build", async () => {
    const person = new Person();
    const reference = (person as any).references.build();
    const job = reference.buildJob();
    await assertIncludes((person as any).jobs, job);
  });

  it("include method in association through should return true for instance added with nested builds", async () => {
    const author = new Author();
    const post = (author as any).posts.build();
    const comment = post.comments.build();
    await assertIncludes((author as any).comments, comment);
  });

  it("through association readonly should be false", async () => {
    const michael = await Person.find(people("michael").id);
    expect((await (michael as any).posts.first()).isReadonly()).toBeFalsy();
    expect((await (michael as any).posts.toArray())[0].isReadonly()).toBeFalsy();
  });

  it("can update through association", async () => {
    const michael = await Person.find(people("michael").id);
    await assertNothingRaised(async () => {
      const firstPost = await (michael as any).posts.first();
      await firstPost.updateBang({ title: "Can write" });
    });
  });

  it("has many through with source scope", async () => {
    const expected = [
      ((await (await Reader.find(readers("michael_welcome").id)).becomes(LazyReader)) as any).id,
    ];
    const ids = (records: any[]) => records.map((r: any) => r.id);
    expect(ids(await ((await Author.first()) as any).lazyReadersSkimmersOrNot.toArray())).toEqual(
      expected,
    );
    expect(
      ids(
        await (
          (await Author.preload(":lazyReadersSkimmersOrNot").first()) as any
        ).lazyReadersSkimmersOrNot.toArray(),
      ),
    ).toEqual(expected);
    expect(
      ids(
        await (
          (await Author.eagerLoad(":lazyReadersSkimmersOrNot").first()) as any
        ).lazyReadersSkimmersOrNot.toArray(),
      ),
    ).toEqual(expected);
  });

  it("has many through with through scope with includes", async () => {
    const expected = [
      ((await (await Reader.find(readers("bob_welcome").id)).becomes(LazyReader)) as any).id,
    ];
    const ids = (records: any[]) => records.map((r: any) => r.id);
    expect(ids(await ((await Author.last()) as any).lazyReadersSkimmersOrNot_2.toArray())).toEqual(
      expected,
    );
    expect(
      ids(
        await (
          (await Author.preload(":lazyReadersSkimmersOrNot_2").last()) as any
        ).lazyReadersSkimmersOrNot_2.toArray(),
      ),
    ).toEqual(expected);
    expect(
      ids(
        await (
          (await Author.eagerLoad(":lazyReadersSkimmersOrNot_2").last()) as any
        ).lazyReadersSkimmersOrNot_2.toArray(),
      ),
    ).toEqual(expected);
  });

  it("has many through with through scope with joins", async () => {
    const expected = [
      ((await (await Reader.find(readers("bob_welcome").id)).becomes(LazyReader)) as any).id,
    ];
    const ids = (records: any[]) => records.map((r: any) => r.id);
    expect(ids(await ((await Author.last()) as any).lazyReadersSkimmersOrNot_3.toArray())).toEqual(
      expected,
    );
    expect(
      ids(
        await (
          (await Author.preload(":lazyReadersSkimmersOrNot_3").last()) as any
        ).lazyReadersSkimmersOrNot_3.toArray(),
      ),
    ).toEqual(expected);
    expect(
      ids(
        await (
          (await Author.eagerLoad(":lazyReadersSkimmersOrNot_3").last()) as any
        ).lazyReadersSkimmersOrNot_3.toArray(),
      ),
    ).toEqual(expected);
  });

  it("duplicated has many through with through scope with joins", async () => {
    const david = await Author.find(authors("david").id);
    await Categorization.create({
      author_id: david.id,
      post_id: posts("thinking").id,
      category_id: categories("technology").id,
    });

    const davidWelcomeGeneral = await Categorization.find(
      categorizations("david_welcome_general").id,
    );
    const first = await Author.first();

    const preloadedGeneralCats = (await Author.preload(
      ":generalPosts",
      ":generalCategorizations",
    ).first())!.generalCategorizations;
    expect(await preloadedGeneralCats).toEqual([davidWelcomeGeneral]);

    const eagerGeneralCats = (await Author.eagerLoad(
      ":generalPosts",
      ":generalCategorizations",
    ).first())!.generalCategorizations;
    expect(await eagerGeneralCats).toEqual([davidWelcomeGeneral]);

    const welcomePost = await Post.find(posts("welcome").id);
    const preloadedGeneralPosts = (await Author.preload(
      ":generalCategorizations",
      ":generalPosts",
    ).first())!.generalPosts;
    expect(await preloadedGeneralPosts).toEqual([welcomePost]);

    const eagerGeneralPosts = (await Author.eagerLoad(
      ":generalCategorizations",
      ":generalPosts",
    ).first())!.generalPosts;
    expect(await eagerGeneralPosts).toEqual([welcomePost]);
  });

  it("has many through polymorphic with rewhere", async () => {
    const post = await TaggedPost.create({ title: "Tagged", body: "Post" });
    const tag = await (post as any).tags.create({ name: "Tag" });
    const preloaded = (await TaggedPost.preload(":tags").last())!.tags;
    expect(await preloaded).toEqual([tag]);
    const eagerLoaded = (await TaggedPost.eagerLoad(":tags").last())!.tags;
    expect(await eagerLoaded).toEqual([tag]);
  });

  it("has many through polymorphic with primary key option", async () => {
    const david = await Author.find(authors("david").id);
    const general = await Category.find(categories("general").id);
    expect(await (david as any).essayCategories.toArray()).toEqual([general]);

    let joinedAuthors = await Author.joins(":essayCategories").where({
      "categories.id": general.id,
    });
    expect(joinedAuthors[0].id).toEqual(david.id);

    const blackbeard = await Owner.find(owners("blackbeard").id);
    expect(await (david as any).essayOwners.toArray()).toEqual([blackbeard]);

    joinedAuthors = await Author.joins(":essayOwners").where("owners.name = 'blackbeard'");
    expect(joinedAuthors[0].id).toEqual(david.id);
  });

  it("has many through with primary key option", async () => {
    const david = await Author.find(authors("david").id);
    const general = await Category.find(categories("general").id);
    expect(await (david as any).essayCategories_2.toArray()).toEqual([general]);

    const joinedAuthors = await Author.joins(":essayCategories_2").where({
      "categories.id": general.id,
    });
    expect(joinedAuthors[0].id).toEqual(david.id);
  });

  it("size of through association should increase correctly when has many association is added", async () => {
    const post = await Post.find(posts("thinking").id);
    const michael = await Person.find(people("michael").id);
    const readersBefore = await (post as any).readers.count();
    await (post as any).people.push(michael);
    expect(await (post as any).readers.count()).toBe(readersBefore + 1);
  });

  it("has many through with default scope on join model", async () => {
    const david = await Author.find(authors("david").id);
    const welcome = await Post.find(posts("welcome").id);
    const commentsOnFirst = await (david as any).commentsOnFirstPosts.toArray();
    const welcomeComments = await (welcome as any).comments.order("id").toArray();
    expect(commentsOnFirst).toEqual(welcomeComments);
  });

  it("create has many through with default scope on join model", async () => {
    const david = await Author.find(authors("david").id);
    const category = await (david as any).specialCategories.create({ name: "Foo" });
    expect(await category.categorizations.where({ special: true }).count()).toBe(1);
  });

  it("joining has many through with distinct", async () => {
    const mary = await Author.joins(":uniqueCategorizedPosts")
      .where({ id: authors("mary").id })
      .first();
    expect(await (mary as any).uniqueCategorizedPosts.size()).toBe(1);
    expect((await (mary as any).uniqueCategorizedPostIds).length).toBe(1);
  });

  it("joining has many through belongs to", async () => {
    const maryCatId = categorizations("mary_thinking_sti").id;
    const postList = await Post.joins(":authorCategorizations")
      .order("posts.id")
      .where({ "categorizations.id": maryCatId });
    expect(postList).toEqual([posts("eager_other"), posts("misc_by_mary"), posts("other_by_mary")]);
  });

  it("select chosen fields only", async () => {
    const david = await Author.find(authors("david").id);
    const first = await (david as any).comments.select("comments.body").first();
    const keys = Object.keys(first.attributes).sort();
    expect(keys).toEqual(["body", "id"].sort());
  });

  it("get has many through belongs to ids with conditions", async () => {
    const mary = await Author.find(authors("mary").id);
    const ids = await (mary as any).categoriesLikeGeneralIds;
    expect([...ids]).toEqual([categories("general").id]);
  });

  it("get collection singular ids on has many through with conditions and include", async () => {
    const person = await Person.first();
    const noCommentIds = await (person as any).postsWithNoCommentIds;
    const noComments = await (person as any).postsWithNoComments.toArray();
    expect([...noCommentIds].sort()).toEqual(noComments.map((p: any) => p.id).sort());
  });

  it("count has many through with named scope", async () => {
    const mary = await Author.find(authors("mary").id);
    expect(await (mary as any).categories.count()).toBe(2);
    expect(await (mary as any).categories.general().count()).toBe(1);
  });

  it("has many through belongs to should update when the through foreign key changes", async () => {
    const post = await Post.find(posts("eager_other").id);

    await (post as any).authorCategorizations.load();
    const proxy = (post as any).association("authorCategorizations");

    expect(proxy.isStaleTarget()).toBeFalsy();
    const mary = await Author.find(authors("mary").id);
    const byId = (a: any, b: any) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    expect((await (post as any).authorCategorizations.toArray()).sort(byId)).toEqual(
      (await (mary as any).categorizations.toArray()).sort(byId),
    );

    (post as any).author_id = authors("david").id;

    expect(proxy.isStaleTarget()).toBeTruthy();
    const david = await Author.find(authors("david").id);
    expect((await (post as any).authorCategorizations.toArray()).sort(byId)).toEqual(
      (await (david as any).categorizations.toArray()).sort(byId),
    );
  });

  it("create with conditions hash on through association", async () => {
    const groucho = await Member.find(members("groucho").id);
    const club = await (groucho as any).clubs.create({});
    const reloaded = await Club.find(club.id);
    expect((await (reloaded as any).membership).favorite).toBe(true);
  });

  it("deleting from has many through a belongs to should not try to update counter", async () => {
    const post = await Post.find(posts("welcome").id);
    const address = await AuthorAddress.find(authorAddresses("david_address").id);

    expect(await (post as any).authorAddresses.toArray()).toContainEqual(address);
    await (post as any).authorAddresses.delete(address);
    expect((post as any).get("author_count")).toBeNull();
  });

  it("primary key option on source", async () => {
    const post = await Post.find(posts("welcome").id);
    const general = await Category.find(categories("general").id);
    await Categorization.create({
      post_id: post.id,
      named_category_name: (general as any).name,
    });

    const namedCats = await (post as any).namedCategories.toArray();
    expect(namedCats).toEqual([general]);

    const namedIds = await (post as any).namedCategoryIds;
    expect([...namedIds]).toEqual([(general as any).name]);

    const reloaded = await Post.find(posts("welcome").id);
    const reloadedIds = await (reloaded as any).namedCategoryIds;
    expect([...reloadedIds]).toEqual([(general as any).name]);
  });

  it("create should not raise exception when join record has errors", async () => {
    (Categorization as any).validate((r: any) => r.errors.add("base", "Invalid Categorization"));
    try {
      await assertNothingRaised(async () => {
        await Category.create({ name: "Fishing", authors: [await Author.first()] });
      });
    } finally {
      (Categorization as any).clearValidatorsBang();
    }
  });

  it("assign array to new record builds join records", async () => {
    const firstAuthor = await Author.first();
    const c = new Category({ name: "Fishing", authors: [firstAuthor] });
    expect(await (c as any).categorizations.size()).toBe(1);
  });

  it("create bang should raise exception when join record has errors", async () => {
    (Categorization as any).validate((r: any) => r.errors.add("base", "Invalid Categorization"));
    try {
      const firstAuthor = await Author.first();
      await expect(
        Category.createBang({ name: "Fishing", authors: [firstAuthor] }),
      ).rejects.toThrow(RecordInvalid);
    } finally {
      (Categorization as any).clearValidatorsBang();
    }
  });

  it("save bang should raise exception when join record has errors", async () => {
    (Categorization as any).validate((r: any) => r.errors.add("base", "Invalid Categorization"));
    try {
      const firstAuthor = await Author.first();
      const c = new Category({ name: "Fishing", authors: [firstAuthor] });
      await expect(c.saveBang()).rejects.toThrow(RecordInvalid);
    } finally {
      (Categorization as any).clearValidatorsBang();
    }
  });

  it("save returns falsy when join record has errors", async () => {
    (Categorization as any).validate((r: any) => r.errors.add("base", "Invalid Categorization"));
    try {
      const firstAuthor = await Author.first();
      const c = new Category({ name: "Fishing", authors: [firstAuthor] });
      expect(await c.save()).toBeFalsy();
    } finally {
      (Categorization as any).clearValidatorsBang();
    }
  });

  it("preloading empty through association via joins", async () => {
    const readerId = readers("michael_welcome").id;
    const person = await Person.createBang({ first_name: "Gaga" });
    const loaded = await Person.where({ id: person.id })
      .where(`readers.id = ${readerId} or 1=1`)
      .references(":readers")
      .includes(":posts");
    const p = loaded[0];
    expect((p as any).posts.loaded).toBeTruthy();
    expect(await (p as any).posts.toArray()).toEqual([]);
  });

  it("preloading empty through with polymorphic source association", async () => {
    const owner = await Owner.create({ name: "Rainbow Unicat" });
    const pet = await Pet.create({ owner_id: owner.id });
    const person = await Person.create({ first_name: "Gaga" });
    const treasure = await Treasure.create({ looter_type: "Person", looter_id: person.id });
    const nonLootedTreasure = await Treasure.create({});
    await PetTreasure.create({
      pet_id: pet.id,
      treasure_id: treasure.id,
      rainbow_color: "Ultra violet indigo",
    });
    await PetTreasure.create({
      pet_id: pet.id,
      treasure_id: nonLootedTreasure.id,
      rainbow_color: "Ultra violet indigo",
    });

    const result = await Owner.where({ name: "Rainbow Unicat" })
      .includes({ ":pets": ":persons" })
      .first();
    const persons = await (result as any).persons.toArray();
    expect(persons).toEqual([person]);
  });

  it("explicitly joining join table", async () => {
    const blackbeard = await Owner.find(owners("blackbeard").id);
    const toys1 = await (blackbeard as any).toys.toArray();
    const toys2 = await (blackbeard as any).toys.withPet().toArray();
    expect(toys2).toEqual(toys1);
  });

  it("has many through with polymorphic source", async () => {
    const general = await Tag.find(tags("general").id);
    const post = await (general as any).taggedPosts.create({ title: "foo", body: "bar" });
    const reloaded = await Post.find(post.id);
    const postTags = await (reloaded as any).tags.toArray();
    expect(postTags).toEqual([general]);
  });

  it("has many through with polymorhic join model", async () => {
    const zine = await Zine.createBang({});

    await assertNothingRaised(async () => {
      await (await (zine as any).polymorphicHumans.build()).saveBang();
    });

    expect(await (zine as any).polymorphicHumans.count()).toEqual(1);
    expect(await (zine as any).interests.count()).toEqual(1);
  });

  it("has many through obeys order on through association", async () => {
    const blackbeard = await Owner.find(owners("blackbeard").id);
    const sql = await (blackbeard as any).toys.toSql();
    expect(sql).toContain("pets.name desc");
    const toyNames = (await (blackbeard as any).toys.toArray()).map(async (t: any) => {
      const pet = await t.pet;
      return pet?.name;
    });
    expect(await Promise.all(toyNames)).toEqual(["parrot", "bulbul"]);
  });

  it("has many through associations sum on columns", async () => {
    const post1 = await Post.create({ title: "active", body: "sample" });
    const post2 = await Post.create({ title: "inactive", body: "sample" });

    const person1 = await Person.create({ first_name: "aaron", followers_count: 1 });
    const person2 = await Person.create({ first_name: "schmit", followers_count: 2 });
    const person3 = await Person.create({ first_name: "bill", followers_count: 3 });
    const person4 = await Person.create({ first_name: "cal", followers_count: 4 });

    for (const person of [person1, person2, person3, person4]) {
      await Reader.create({ post_id: post1.id, person_id: person.id });
    }
    for (const person of [person1, person2, person3, person4]) {
      await Reader.create({ post_id: post2.id, person_id: person.id });
    }

    const activePersons = Person.joins(":readers")
      .joins(":posts")
      .distinct()
      .where({ "posts.title": "active" });

    const sum = (await activePersons).reduce((acc: number, p: any) => acc + p.followers_count, 0);
    expect(sum).toEqual(10);
    expect(await activePersons.sum("followers_count")).toEqual(10);
    expect(await activePersons.sum("followers_count")).toEqual(sum);
  });

  it("has many through associations on new records use null relations", async () => {
    const person = new Person();

    await assertNoQueries(async () => {
      expect(await (person as any).posts.toArray()).toEqual([]);
      expect(await (person as any).posts.where({ body: "omg" }).toArray()).toEqual([]);
      expect(await (person as any).posts.pluck("body")).toEqual([]);
      expect(await (person as any).posts.sum("tags_count")).toEqual(0);
      expect(await (person as any).posts.count()).toEqual(0);
    });
  });

  it("has many through with default scope on the target", async () => {
    const michael = await Person.find(people("michael").id);
    const firstPosts = await (michael as any).firstPosts.toArray();
    expect(firstPosts.map((p: any) => p.id)).toEqual([posts("thinking").id]);

    const michaelAuthorless = await Reader.find(readers("michael_authorless").id);
    await michaelAuthorless.update({ first_post_id: 1 });
    const reloaded = await Person.find(people("michael").id);
    const firstPostsReloaded = await (reloaded as any).firstPosts.toArray();
    expect(firstPostsReloaded.map((p: any) => p.id)).toEqual([posts("thinking").id]);
  });

  it("has many through with includes in through association scope", async () => {
    const welcome = await Post.find(posts("welcome").id);
    const extra = await (welcome as any).authorAddressExtraWithAddress.toArray();
    assertNotEmpty(extra);
  });

  it("insert records via has many through association with scope", async () => {
    const club = await Club.create({});
    const member = await Member.create({});
    await Membership.create({ club_id: club.id, member_id: member.id });

    await (club as any).favorites.push(member);
    expect(await (club as any).favorites.toArray()).toEqual([member]);

    await club.reload();
    expect(await (club as any).favorites.toArray()).toEqual([member]);
  });

  it("insert records via has many through association with scope and association name different from the joining table name", async () => {
    const club = await Club.create({});
    const member = await Member.create({});
    await Membership.create({ club_id: club.id, member_id: member.id });

    await (club as any).customFavorites.push(member);
    expect(await (club as any).customFavorites.toArray()).toEqual([member]);

    await club.reload();
    expect(await (club as any).customFavorites.toArray()).toEqual([member]);
  });

  it("has many through unscope default scope", async () => {
    const post = await Post.createBang({ title: "Beaches", body: "I like beaches!" });
    await Reader.createBang({ person_id: people("david").id, post_id: post.id });
    await LazyReader.createBang({ person_id: people("susan").id, post_id: post.id });

    expect((await (post as any).people.toArray()).length).toEqual(2);
    expect((await (post as any).lazyPeople.toArray()).length).toEqual(1);

    expect((await (post as any).lazyReadersUnscopeSkimmers.toArray()).length).toEqual(2);
    expect((await (post as any).lazyPeopleUnscopeSkimmers.toArray()).length).toEqual(2);
  });

  it("has many through unscope respects join model default scope", async () => {
    const author = authors("david");

    const activePost = await PostWithWhereDefaultScope.createBang({
      author,
      title: "test post",
      body: "this is an active post",
    });
    const deletedPost = await PostWithWhereDefaultScope.createBang({
      author,
      title: "test post 2",
      body: "this is a deleted post",
      deleted_at: new Date(),
    });

    await CommentOnPostWithWhereDefaultScope.createBang({ body: "hi!", post: activePost });
    await CommentOnPostWithWhereDefaultScope.createBang({
      body: "hi!",
      post: activePost,
      deleted_at: new Date(),
    });
    await CommentOnPostWithWhereDefaultScope.createBang({
      body: "hi!",
      post: deletedPost,
      deleted_at: new Date(),
    });

    expect(await author.commentsOnPostsWithWhereDefaultScope.count()).toBe(2);
  });

  it("has many through add with sti middle relation", async () => {
    const club = await SuperClub.create({ name: "Fight Club" });
    const member = await Member.create({ name: "Tyler Durden" });

    await (club as any).members.push(member);
    expect(await SuperMembership.where({ member_id: member.id, club_id: club.id }).count()).toBe(1);
  });

  it("build for has many through association", async () => {
    const nsa = await Organization.find(organizations("nsa").id);
    const author = await nsa.association("author").loadTarget();
    const postDirect = await (author as any).posts.build();
    const postThrough = await (nsa as any).posts.build();
    expect(postDirect.author_id).toBe(postThrough.author_id);
  });

  it("has many through with scope that should not be fully merged", async () => {
    Club.hasMany(
      "distinctMemberships",
      function (this: any) {
        return this.distinct();
      },
      {
        className: "Membership",
      },
    );
    Club.hasMany("specialFavorites", {
      through: "distinctMemberships",
      source: "member",
    });
    const newClub = new Club();
    const val = (newClub as any).specialFavorites.distinctValue;
    expect(val).toBeNull();
  });

  it("has many through do not cache association reader if the though method has default scopes", async () => {
    const member = await Member.create({});
    const club = await Club.create({});
    await TenantMembership.create({ member_id: member.id, club_id: club.id });

    TenantMembership.currentMember = member;
    try {
      const tenantClubs = await (member as any).tenantClubs.toArray();
      expect(tenantClubs).toEqual([club]);

      TenantMembership.currentMember = null;

      const otherMember = await Member.create({});
      const otherClub = await Club.create({});
      await TenantMembership.create({ member_id: otherMember.id, club_id: otherClub.id });

      const otherTenantClubs = await (otherMember as any).tenantClubs.toArray();
      expect(otherTenantClubs).toEqual([otherClub]);
    } finally {
      TenantMembership.currentMember = null;
    }
  });

  it("has many through with scope that has joined same table with parent relation", async () => {
    const david = await Author.find(authors("david").id);
    const result = await Author.joins(":commentsForFirstAuthor").take();
    expect(result).toEqual(david);
  });

  it("has many through with left joined same table with through table", async () => {
    const mary = await Author.find(authors("mary").id);
    const eagerOther = await Comment.find(comments("eager_other_comment1").id);
    const result = await (mary as any).comments.leftJoins(":post").toArray();
    expect(result).toEqual([eagerOther]);
  });

  it("has many through with unscope should affect to through scope", async () => {
    const mary = await Author.find(authors("mary").id);
    const eagerOther = await Comment.find(comments("eager_other_comment1").id);
    const result = await (mary as any).unorderedComments.toArray();
    expect(result).toEqual([eagerOther]);
  });

  it("has many through with scope should accept string and hash join", async () => {
    const david = await Author.find(authors("david").id);
    const result = await Author.joins({
      ":commentsForFirstAuthor": ":post",
    })
      .joins("inner join posts posts_alias on authors.id = posts_alias.author_id")
      .eagerLoad(":categories")
      .take();
    expect(result).toEqual(david);
  });

  it("has many through with scope should respect table alias", async () => {
    const family = await Family.createBang({});
    const users = [await User.createBang({}), await User.createBang({}), await User.createBang({})];
    await FamilyTree.createBang({ member_id: users[0].id, family_id: family.id });
    await FamilyTree.createBang({ member_id: users[1].id, family_id: family.id });
    await FamilyTree.createBang({ member_id: users[2].id, family_id: family.id, token: "wat" });

    expect((await (users[0] as any).familyMembers.toArray()).length).toEqual(2);
    expect((await (users[2] as any).familyMembers.toArray()).length).toEqual(0);
  });

  const ids = (records: any[]) =>
    records.map((r: any) => r.id).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  it("through scope is affected by unscoping", async () => {
    const author = authors("david");

    const expected = ids(await author.comments);
    await FirstPost.unscoped(async () => {
      expect(ids(await author.commentsOnFirstPosts)).toEqual(expected);
    });
  });

  it("through scope isnt affected by scoping", async () => {
    const author = authors("david");
    const expected = ids(await author.commentsOnFirstPosts);

    const inside = await FirstPost.where({ id: 2 }).scoping(async () => {
      author.commentsOnFirstPosts.reset();
      return author.commentsOnFirstPosts.toArray();
    });

    expect(ids(inside)).toEqual(expected);
  });

  it("incorrectly ordered through associations", async () => {
    await expect(
      DeveloperWithIncorrectlyOrderedHasManyThrough.create({
        companies: [await Company.create({})],
      }),
    ).rejects.toThrow();
  });

  it("has many through update ids with conditions", async () => {
    const author = await Author.create({ name: "Bill" });
    const general = await Category.find(categories("general").id);

    await author.update({
      specialCategoriesWithConditionIds: [general.id],
      nonspecialCategoriesWithConditionIds: [general.id],
    });

    expect(await (author as any).specialCategoriesWithConditionIds).toEqual([general.id]);
    expect(await (author as any).nonspecialCategoriesWithConditionIds).toEqual([general.id]);

    await author.update({ nonspecialCategoriesWithConditionIds: [] });
    await author.reload();

    expect(await (author as any).specialCategoriesWithConditionIds).toEqual([general.id]);
    expect(await (author as any).nonspecialCategoriesWithConditionIds).toEqual([]);
  });

  it("has many through from same parent to same child creates join models", async () => {
    const club = new Club({ name: "Awesome Rails Club" });
    const member = club.simpleMembers.build({ name: "Jane Doe" });

    const program = new Program({ name: "Learn Ruby on Rails" });
    await program.members.push(member);

    await club.programs.push(program);

    await club.saveBang();

    expect(await program.enrollments.size()).toBe(1);
    expect(await club.simpleMemberships.size()).toBe(1);
  });

  it("single has many through association with unpersisted parent instance", async () => {
    class PostWithSingleHasManyThrough extends Post {
      static {
        this.hasMany("subscriptions", { through: "author" });
      }
    }
    constSet(TopLevel, "PostWithSingleHasManyThrough", PostWithSingleHasManyThrough);

    const post = new PostWithSingleHasManyThrough();
    const mary = await Author.find(authors("mary").id);
    (post as any).author = mary;
    const book1 = await Book.create({ name: "essays on single has many through associations 1" });
    await (mary as any).books.push(book1);
    const sub1 = (await Subscription.first())!;
    await (book1 as any).subscriptions.push(sub1);
    const subs = await (post as any).subscriptions.toArray();
    expect(subs).toEqual([sub1]);

    const bob = await Author.find(authors("bob").id);
    (post as any).author = bob;
    const book2 = await Book.create({ name: "essays on single has many through associations 2" });
    await (bob as any).books.push(book2);
    const sub2 = (await Subscription.second())!;
    await (book2 as any).subscriptions.push(sub2);
    const subs2 = await (post as any).subscriptions.toArray();
    expect(subs2).toEqual([sub2]);
  });

  it("nested has many through association with unpersisted parent instance", async () => {
    class PostWithNestedHasManyThrough extends Post {
      static {
        this.hasMany("books", { through: "author" });
        this.hasMany("subscriptions", { through: "books" });
      }
    }
    constSet(TopLevel, "PostWithNestedHasManyThrough", PostWithNestedHasManyThrough);

    const post = new PostWithNestedHasManyThrough();
    const mary = await Author.find(authors("mary").id);
    (post as any).author = mary;
    const book1 = await Book.create({ name: "essays on nested has many through associations 1" });
    await (mary as any).books.push(book1);
    const sub1 = (await Subscription.first())!;
    await (book1 as any).subscriptions.push(sub1);
    const subs = await (post as any).subscriptions.toArray();
    expect(subs).toEqual([sub1]);

    const bob = await Author.find(authors("bob").id);
    (post as any).author = bob;
    const book2 = await Book.create({ name: "essays on nested has many through associations 2" });
    await (bob as any).books.push(book2);
    const sub2 = (await Subscription.second())!;
    await (book2 as any).subscriptions.push(sub2);
    const subs2 = await (post as any).subscriptions.toArray();
    expect(subs2).toEqual([sub2]);
  });

  it("child is visible to join model in add association callbacks", async () => {
    for (const callbackName of ["beforeAdd", "afterAdd"] as const) {
      class SentientTreasure extends Treasure {
        static {
          this.hasMany("petTreasures", {
            foreignKey: "treasure_id",
            [callbackName]: async (owner: any, added: any) => {
              const pet = await added.association("pet").loadTarget();
              if (!pet) throw new Error("No pet!");
            },
          });
          this.hasMany("pets", { through: "petTreasures" });
        }
      }
      constSet(TopLevel, "SentientTreasure", SentientTreasure);

      const treasure = new SentientTreasure();
      const mochi = await Pet.find(pets("mochi").id);
      await assertNothingRaised(() => (treasure as any).pets.push(mochi));
    }
  });

  it("circular autosave association correctly saves multiple records", async () => {
    const cs180 = new Seminar({ name: "CS180" });
    const fall = new Session({ name: "Fall" });
    const sections = [
      await (cs180 as any).sections.build({ short_name: "A" }),
      await (cs180 as any).sections.build({ short_name: "B" }),
    ];
    await (fall as any).sections.push(...sections);
    await fall.save();
    await fall.reload();
    const fallSections = (await (fall as any).sections.toArray()).sort(
      (a: any, b: any) => Number(a.id) - Number(b.id),
    );
    expect(fallSections).toEqual(sections);
  });

  it("post has many tags through association with composite query constraints", async () => {
    const blogPost = await ShardedBlogPost.find(shardedBlogPosts("great_post_blog_one").id);
    const expectedTagIds = (
      await ShardedBlogPostTag.where({
        blog_post_id: (blogPost as any).id,
        blog_id: (blogPost as any).blog_id,
      })
    ).map((t: any) => t.tag_id);

    const tagIds: any[] = [];
    const tags2 = await (blogPost as any).tags.toArray();
    for (const t of tags2) tagIds.push(t.id);

    const quotedTagsBlogId = self().quoteTableName("sharded_tags.blog_id");
    const quotedPostsTagsBlogId = self().quoteTableName("sharded_blog_posts_tags.blog_id");
    const tagsSql = await (blogPost as any).tags.toSql();
    expect(tagsSql).toMatch(
      new RegExp(`ON.*${quotedTagsBlogId} = ${quotedPostsTagsBlogId}.*WHERE`, "i"),
    );
    expect(tagsSql).toMatch(new RegExp(`WHERE.*${quotedPostsTagsBlogId}`, "i"));

    assertNotEmpty(tagIds);
    expect([...tagIds].map(Number).sort()).toEqual([...expectedTagIds].map(Number).sort());
  });

  it("tags has manu posts through association with composite query constraints", async () => {
    const tag = await ShardedTag.find(shardedTags("short_read_blog_one").id);
    const expectedBlogPostIds = (
      await ShardedBlogPostTag.where({
        tag_id: (tag as any).id,
        blog_id: (tag as any).blog_id,
      })
    ).map((t: any) => t.blog_post_id);

    const blogPosts2 = await (tag as any).blogPosts.toArray();
    const blogPostIds = blogPosts2.map((p: any) => p.id);

    const quotedBlogPostsBlogId = self().quoteTableName("sharded_blog_posts.blog_id");
    const quotedPostsTagsBlogId = self().quoteTableName("sharded_blog_posts_tags.blog_id");
    const blogPostsSql = await (tag as any).blogPosts.toSql();
    expect(blogPostsSql).toMatch(
      new RegExp(`ON.*${quotedBlogPostsBlogId} = ${quotedPostsTagsBlogId}.*WHERE`, "i"),
    );
    expect(blogPostsSql).toMatch(new RegExp(`WHERE.*${quotedPostsTagsBlogId}`, "i"));

    assertNotEmpty(blogPostIds);
    expect([...blogPostIds].map(Number).sort()).toEqual(
      [...expectedBlogPostIds].map(Number).sort(),
    );
  });

  it("loading cpk association with unpersisted owner", async () => {
    const order = await CpkOrder.create({ shop_id: 1 });
    const book = new (await import("../../models/cpk.js").then(
      (m) => m.CpkBookWithOrderAgreements,
    ))({
      id: [1, 2],
    });
    (book as any).order = order;
    const agreement = await (
      await import("../../models/cpk.js").then((m) => m.CpkOrderAgreement)
    ).create({ order_id: (order as any).id_value });
    const agreements = await (book as any).orderAgreements.toArray();
    expect(agreements).toEqual([agreement]);
  });

  it("cpk stale target", async () => {
    const order = await CpkOrder.create({ shop_id: 1 });
    const book = await (
      await import("../../models/cpk.js").then((m) => m.CpkBookWithOrderAgreements)
    ).create({
      id: [1, 2],
      order_id: (order as any).id_value,
    });
    await (
      await import("../../models/cpk.js").then((m) => m.CpkOrderAgreement)
    ).create({ order_id: (order as any).id_value });

    await (book as any).orderAgreements.load();
    (book as any).order = new CpkOrder();

    expect((book as any).association("orderAgreements").isStaleTarget()).toBeTruthy();
  });

  it("cpk association build through singular", async () => {
    const { CpkOrderWithSingularBookChapters } = await import("../../models/cpk.js");
    const order = await CpkOrderWithSingularBookChapters.createBang({ id: [1, 2] });
    const book = await (order as any).createBookBang({ id: [3, 4] });
    const chapter = (order as any).chapters.build();

    expect((await chapter.association("book").loadTarget())?.id).toEqual(book.id);
  });
});

describe("DeprecatedHasManyThroughAssociationsTest", () => {
  fixtures(["authors", "authorAddresses"]);

  const model = DATSAuthor;
  let author: DATSAuthor;

  beforeEach(async () => {
    author = (await model.first())!;
  });

  it("the has_many itself is deprecated", async () => {
    await assertNotDeprecatedAssociation("comments", { model }, () => author.comments);

    await assertDeprecatedAssociation(
      "deprecatedHasManyThrough",
      { model, context: contextForMethod("deprecatedHasManyThrough") },
      () => author.deprecatedHasManyThrough,
    );
  });

  it("the through association is deprecated", async () => {
    await assertDeprecatedAssociation(
      "deprecatedPosts",
      { model, context: contextForThrough("deprecatedThrough", { model }) },
      () => author.deprecatedThrough,
    );
  });

  it("the source association is deprecated", async () => {
    await assertDeprecatedAssociation(
      "deprecatedComments",
      { model: DATSPost, context: contextForThrough("deprecatedSource", { model }) },
      () => author.deprecatedSource,
    );
  });

  it("all deprecated", async () => {
    await assertDeprecatedAssociation(
      "deprecatedAll",
      { model, context: contextForMethod("deprecatedAll") },
      () => author.deprecatedAll,
    );

    await assertDeprecatedAssociation(
      "deprecatedPosts",
      { model, context: contextForThrough("deprecatedAll", { model }) },
      () => author.deprecatedAll,
    );

    await assertDeprecatedAssociation(
      "deprecatedComments",
      { model: DATSPost, context: contextForThrough("deprecatedAll", { model }) },
      () => author.deprecatedAll,
    );
  });

  it("deprecated nested association", async () => {
    await assertDeprecatedAssociation(
      "deprecatedAuthorFavorites",
      { model, context: contextForThrough("deprecatedNested", { model }) },
      () => author.deprecatedNested.toArray(),
    );
  });
});
