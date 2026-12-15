import { DescendantsTracker } from "@blazetrails/activesupport";
import { describe, it, expect, beforeEach } from "vitest";
import "../../models/dats.js";
import {
  assertDeprecatedAssociation,
  assertNotDeprecatedAssociation,
  contextForMethod,
  contextForThrough,
} from "../../support/deprecated-associations-test-helpers.js";
import { DATSAuthor } from "../../models/dats/author.js";
import { DATSPost } from "../../models/dats/post.js";
import { SingularAssociation } from "../../../lib/associations/singular-association.js";
import { ArgumentError } from "@blazetrails/activemodel";
import { constSet } from "@blazetrails/ruby-compat/include";
import { rbFSend, TopLevel } from "@blazetrails/ruby-compat/object";
import { Base } from "../../../lib/index.js";
import { fixtures } from "../../support/use-fixtures.js";
import { assertQueriesCount, assertNoQueries } from "../../../lib/testing/query-assertions.js";
import {
  assert,
  assertPredicate,
  assertNotPredicate,
  assertNothingRaised,
  assertDifference,
  assertNoDifference,
} from "@blazetrails/activesupport/testing/assertions";
import {
  HasOneThroughCantAssociateThroughCollection,
  HasOneAssociationPolymorphicThroughError,
} from "../../../lib/associations/errors.js";
import { Member } from "../../models/member.js";
import { Club } from "../../models/club.js";
import {
  Membership,
  CurrentMembership,
  SuperMembership,
  SelectedMembership,
  TenantMembership,
} from "../../models/membership.js";
import { Sponsor } from "../../models/sponsor.js";
import { Organization } from "../../models/organization.js";
import { MemberDetail } from "../../models/member-detail.js";
import { MemberType } from "../../models/member-type.js";
import { Minivan } from "../../models/minivan.js";
import { Dashboard } from "../../models/dashboard.js";
import { Speedometer } from "../../models/speedometer.js";
import { Category, SpecialCategory } from "../../models/category.js";
import { Author, AuthorAddress } from "../../models/author.js";
import { Essay } from "../../models/essay.js";
import { Owner } from "../../models/owner.js";
import { Post, FirstPost } from "../../models/post.js";
import { Comment, SpecialComment } from "../../models/comment.js";
import { Categorization } from "../../models/categorization.js";
import { Customer } from "../../models/customer.js";
import { Carrier } from "../../models/carrier.js";
import { CustomerCarrier } from "../../models/customer-carrier.js";
import { ShopAccount } from "../../models/shop-account.js";
import { CpkOrder, CpkBookWithOrderAgreements, CpkOrderAgreement } from "../../models/cpk.js";

async function readHasOne(owner: any, name: string): Promise<any> {
  return await owner.association(name).reader;
}

function tgt(owner: any, name: string): any {
  return owner.association(name).target;
}

describe("HasOneThroughAssociationsTest", () => {
  const {
    self,
    members,
    clubs,
    memberships,
    organizations,
    categories,
    authors,
    owners,
    minivans,
    dashboards,
    speedometers,
    posts,
  } = fixtures([
    "memberTypes",
    "members",
    "clubs",
    "memberships",
    "sponsors",
    "organizations",
    "minivans",
    "dashboards",
    "speedometers",
    "authors",
    "authorAddresses",
    "posts",
    "comments",
    "categories",
    "essays",
    "owners",
  ]);

  constSet(TopLevel, "Member", Member);
  constSet(TopLevel, "Club", Club);
  constSet(TopLevel, "Membership", Membership);
  constSet(TopLevel, "CurrentMembership", CurrentMembership);
  constSet(TopLevel, "SuperMembership", SuperMembership);
  constSet(TopLevel, "SelectedMembership", SelectedMembership);
  constSet(TopLevel, "TenantMembership", TenantMembership);
  constSet(TopLevel, "Sponsor", Sponsor);
  constSet(TopLevel, "Organization", Organization);
  constSet(TopLevel, "MemberDetail", MemberDetail);
  constSet(TopLevel, "MemberType", MemberType);
  constSet(TopLevel, "Minivan", Minivan);
  constSet(TopLevel, "Dashboard", Dashboard);
  constSet(TopLevel, "Speedometer", Speedometer);
  Category.inheritanceColumn = "type";
  constSet(TopLevel, "Category", Category);
  constSet(TopLevel, "SpecialCategory", SpecialCategory);
  constSet(TopLevel, "Author", Author);
  constSet(TopLevel, "AuthorAddress", AuthorAddress);
  constSet(TopLevel, "Essay", Essay);
  constSet(TopLevel, "Owner", Owner);
  constSet(TopLevel, "Post", Post);
  constSet(TopLevel, "FirstPost", FirstPost);
  constSet(TopLevel, "Comment", Comment);
  constSet(TopLevel, "SpecialComment", SpecialComment);
  constSet(TopLevel, "Categorization", Categorization);
  constSet(TopLevel, "Customer", Customer);
  constSet(TopLevel, "Carrier", Carrier);
  constSet(TopLevel, "CustomerCarrier", CustomerCarrier);
  constSet(TopLevel, "ShopAccount", ShopAccount);

  it("has one through with has one", async () => {
    const member = members("groucho");
    expect((await readHasOne(member, "club"))?.id).toBe(clubs("boring_club").id);
  });

  it("has one through executes limited query", async () => {
    const member = members("groucho");
    const boringClub = clubs("boring_club");
    await self().assertQueriesMatch(/LIMIT|ROWNUM <=|FETCH FIRST/, {}, async () => {
      expect((await readHasOne(member, "generalClub"))?.id).toBe(boringClub.id);
    });
  });

  it("creating association creates through record", async () => {
    const newMember = await Member.create({ name: "Chris" });
    await (newMember.association("club") as SingularAssociation).writer(
      await Club.create({ name: "LRUG" }),
    );
    await newMember.save();
    expect(await readHasOne(newMember, "currentMembership")).not.toBeNull();
    expect(await readHasOne(newMember, "club")).not.toBeNull();
  });

  it("association create constructor creates through record", async () => {
    const newMember = await Member.create({ name: "Chris" });
    await (newMember.association("club") as any).create();
    expect(await readHasOne(newMember, "currentMembership")).not.toBeNull();
    expect(await readHasOne(newMember, "club")).not.toBeNull();
  });

  it("creating association builds through record", async () => {
    const newMember = await Member.create({ name: "Chris" });
    const newClub = await (newMember.association("club") as any).build();
    assert(tgt(newMember, "currentMembership"));
    expect(tgt(newMember, "club")).toBe(newClub);
    assertPredicate(newClub, (r: any) => r.isNewRecord());
    assertPredicate(tgt(newMember, "currentMembership"), (r: any) => r.isNewRecord());
    assert(await newMember.save());
    assertPredicate(newClub, (r: any) => r.isPersisted());
    assertPredicate(tgt(newMember, "currentMembership"), (r: any) => r.isPersisted());
  });

  it("association build constructor builds through record", async () => {
    const newMember = await Member.create({ name: "Chris" });
    const newClub = await (newMember.association("club") as any).build();
    assert(tgt(newMember, "currentMembership"));
    expect(tgt(newMember, "club")).toBe(newClub);
    assertPredicate(newClub, (r: any) => r.isNewRecord());
    assertPredicate(tgt(newMember, "currentMembership"), (r: any) => r.isNewRecord());
    assert(await newMember.save());
    assertPredicate(newClub, (r: any) => r.isPersisted());
    assertPredicate(tgt(newMember, "currentMembership"), (r: any) => r.isPersisted());
  });

  it("creating association builds through record for new", async () => {
    const newMember = new Member({ name: "Jane" });
    await (newMember.association("club") as SingularAssociation).writer(clubs("moustache_club"));
    expect(tgt(newMember, "currentMembership")).toBeTruthy();
    expect(
      tgt(newMember, "currentMembership").club?.id ?? tgt(newMember, "currentMembership").club_id,
    ).toBeTruthy();
    expect(tgt(newMember, "club")?.id).toBe(clubs("moustache_club").id);
    expect(await newMember.save()).toBe(true);
    expect((await readHasOne(newMember, "club"))?.id).toBe(clubs("moustache_club").id);
  });

  it("building multiple associations builds through record", async () => {
    const memberType = await MemberType.create({});
    await Member.create({});
    const memberDetailWithOneAssociation = new MemberDetail({ memberType });
    assertPredicate(tgt(memberDetailWithOneAssociation, "member"), (r: any) => r.isNewRecord());
    const memberDetailWithTwoAssociations = new MemberDetail({
      memberType,
      admittable: await Member.create({}),
    });
    assertPredicate(tgt(memberDetailWithTwoAssociations, "member"), (r: any) => r.isNewRecord());
  });

  it("building works with has one through belongs to", async () => {
    const newMember = await Member.create({ name: "Joe" });
    await (newMember.association("currentMembership") as any).createBang();
    const newClub = await (newMember.association("club") as any).build();

    expect(newMember.association("club").target).toBe(newClub);
  });

  it("creating multiple associations creates through record", async () => {
    const memberType = await MemberType.create({});
    await Member.create({});
    const memberDetailWithOneAssociation = await MemberDetail.create({ memberType });
    assertNotPredicate(tgt(memberDetailWithOneAssociation, "member"), (r: any) => r.isNewRecord());
    const memberDetailWithTwoAssociations = await MemberDetail.create({
      memberType,
      admittable: await Member.create({}),
    });
    assertNotPredicate(tgt(memberDetailWithTwoAssociations, "member"), (r: any) => r.isNewRecord());
  });

  it("creating association sets both parent ids for new", async () => {
    const member = new Member({ name: "Sean Griffin" });
    const club = new Club({ name: "Da Club" });
    await (member.association("club") as SingularAssociation).writer(club);
    await member.save();
    expect(member.id).toBeTruthy();
    expect(club.id).toBeTruthy();
    const currentMembership = await readHasOne(member, "currentMembership");
    expect(currentMembership.readAttribute("member_id")).toBe(Number(member.id));
    expect(currentMembership.readAttribute("club_id")).toBe(Number(club.id));
  });

  it("replace target record", async () => {
    const member = members("groucho");
    const newClub = await Club.create({ name: "Marx Bros" });
    await (member.association("club") as SingularAssociation).writer(newClub);
    await member.save();
    await member.reload();
    expect((await readHasOne(member, "club"))?.id).toBe(newClub.id);
  });

  it("replacing target record deletes old association", async () => {
    const member = members("groucho");
    await assertNoDifference(
      () => Membership.count(),
      null,
      async () => {
        const newClub = await Club.create({ name: "Bananarama" });
        await (member.association("club") as SingularAssociation).writer(newClub);
        await member.save();
        await member.reload();
      },
    );
  });

  it("set record to nil should delete association", async () => {
    const member = members("groucho");
    await (member.association("club") as SingularAssociation).writer(null);
    await member.save();
    await member.reload();
    expect(await readHasOne(member, "currentMembership")).toBeNull();
    expect(await readHasOne(member, "club")).toBeNull();
  });

  it("set record after delete association", async () => {
    const member = members("groucho");
    await (member.association("club") as SingularAssociation).writer(null);
    await member.save();
    await (member.association("club") as SingularAssociation).writer(clubs("moustache_club"));
    await member.save();
    await member.reload();
    expect((await readHasOne(member, "club"))?.id).toBe(clubs("moustache_club").id);
  });

  it("has one through polymorphic", async () => {
    const member = members("groucho");
    expect((await readHasOne(member, "sponsorClub"))?.id).toBe(clubs("moustache_club").id);
  });

  it("has one through eager loading", async () => {
    let loaded: any[] = [];
    await assertQueriesCount(3, async () => {
      loaded = await Member.all().includes(":club").where("name = ?", "Groucho Marx");
    });
    expect(loaded.length).toBe(1);
    await assertNoQueries(async () => {
      expect(loaded[0].association("club").target).not.toBeNull();
    });
  });

  it("has one through eager loading through polymorphic", async () => {
    let loaded: any[] = [];
    await assertQueriesCount(3, async () => {
      loaded = await Member.all().includes(":sponsorClub").where("name = ?", "Groucho Marx");
    });
    expect(loaded.length).toBe(1);
    await assertNoQueries(async () => {
      expect(loaded[0].association("sponsorClub").target).not.toBeNull();
    });
  });

  it("has one through with conditions eager loading", async () => {
    const member = members("groucho");
    expect(
      ((await Member.all().includes(":favoriteClub").find(member.id)) as any).association(
        "favoriteClub",
      ).target?.id,
    ).toBe(clubs("moustache_club").id);
    await memberships("membership_of_favorite_club").updateColumns({ favorite: false });
    const refetched = (await Member.all().includes(":favoriteClub").find(member.id)) as any;
    await refetched.reload();
    expect(refetched.association("favoriteClub").target).toBeNull();

    expect(
      ((await Member.all().includes(":hairyClub").find(member.id)) as any).association("hairyClub")
        .target?.id,
    ).toBe(clubs("moustache_club").id);
    await clubs("moustache_club").updateColumns({ name: "Association of Clean-Shaven Persons" });
    const refetched2 = (await Member.all().includes(":hairyClub").find(member.id)) as any;
    await refetched2.reload();
    expect(refetched2.association("hairyClub").target).toBeNull();
  });

  it("has one through polymorphic with source type", async () => {
    expect((await readHasOne(clubs("moustache_club"), "sponsoredMember"))?.id).toBe(
      members("groucho").id,
    );
  });

  it("eager has one through polymorphic with source type", async () => {
    const loaded = await Club.all()
      .includes(":sponsoredMember")
      .where("name = ?", "Moustache and Eyebrow Fancier Club");
    await assertNoQueries(() => {
      expect(loaded[0].association("sponsoredMember").target).not.toBeNull();
    });
  });

  it("has one through nonpreload eagerloading", async () => {
    let loaded: any[] = [];
    await assertQueriesCount(1, async () => {
      loaded = await Member.all()
        .includes(":club")
        .where("members.name = ?", "Groucho Marx")
        .order("clubs.name")
        .references("clubs");
    });
    expect(loaded.length).toBe(1);
    await assertNoQueries(() => {
      expect(loaded[0].association("club").target).not.toBeNull();
    });
  });

  it("has one through nonpreload eager loading through polymorphic", async () => {
    let loaded: any[] = [];
    await assertQueriesCount(1, async () => {
      loaded = await Member.all()
        .includes(":sponsorClub")
        .where("members.name = ?", "Groucho Marx")
        .order("clubs.name")
        .references("clubs");
    });
    expect(loaded.length).toBe(1);
    await assertNoQueries(() => {
      expect(loaded[0].association("sponsorClub").target).not.toBeNull();
    });
  });

  it("has one through nonpreload eager loading through polymorphic with more than one through record", async () => {
    const member = members("groucho");
    await new Sponsor({ sponsorClub: clubs("outrageous_club"), sponsorable: member }).save();
    let loaded: any[] = [];
    await assertQueriesCount(1, async () => {
      loaded = await Member.all()
        .includes(":sponsorClub")
        .where("members.name = ?", "Groucho Marx")
        .order("clubs.name DESC")
        .references("clubs");
    });
    expect(loaded.length).toBe(1);
    await assertNoQueries(() => {
      expect(loaded[0].association("sponsorClub").target).not.toBeNull();
    });
    expect(loaded[0].association("sponsorClub").target?.id).toBe(clubs("outrageous_club").id);
  });

  it("uninitialized has one through should return nil for unsaved record", async () => {
    expect(await readHasOne(new Member(), "club")).toBeNull();
  });

  it("assigning association correctly assigns target", async () => {
    const newMember = await Member.create({ name: "Chris" });
    const newClub = await Club.create({ name: "LRUG" });
    await (newMember.association("club") as SingularAssociation).writer(newClub);
    expect(tgt(newMember, "club")?.id).toBe(newClub.id);
  });

  it.skip("has one through proxy should not respond to private methods", () => {
    // PERMANENT-SKIP: asserts NoMethodError on a private call — CLAUDE.md § "Method visibility is compile-time only".
  });

  it("has one through proxy should respond to private methods via send", async () => {
    const member = members("groucho");
    rbFSend(clubs("moustache_club"), "privateMethod");
    await assertNothingRaised(async () => {
      rbFSend(await member.club, "privateMethod");
    });
  });

  const memberDetailCount = async (member: any): Promise<number> =>
    await MemberDetail.where({ member_id: member.id }).count();

  it("assigning to has one through preserves decorated join record", async () => {
    const member = members("groucho");
    const organization = organizations("nsa");
    await assertDifference(
      () => memberDetailCount(member),
      1,
      null,
      async () => {
        const memberDetail = new MemberDetail({ extra_data: "Extra" });
        await (member.association("memberDetail") as SingularAssociation).writer(memberDetail);
        await (member.association("organization") as SingularAssociation).writer(organization);
        await member.save();
      },
    );
    expect((await readHasOne(member, "organization"))?.id).toBe(organization.id);
    const orgMembers = (await organization.association("members").loadTarget()) as any[];
    expect(orgMembers.map((m: any) => m.id)).toContain(member.id);
    expect((await readHasOne(member, "memberDetail"))?.readAttribute("extra_data")).toBe("Extra");
  });

  it("reassigning has one through", async () => {
    const member = members("groucho");
    const organization = organizations("nsa");
    const newOrganization = organizations("discordians");

    const memberIds = async (o: any): Promise<unknown[]> => {
      await o.association("members").reload();
      return (o.association("members").target as any[]).map((m: any) => m.id);
    };

    await assertDifference(
      () => memberDetailCount(member),
      1,
      null,
      async () => {
        const memberDetail = new MemberDetail({ extra_data: "Extra" });
        await (member.association("memberDetail") as SingularAssociation).writer(memberDetail);
        await (member.association("organization") as SingularAssociation).writer(organization);
        await member.save();
      },
    );
    expect((await readHasOne(member, "organization"))?.id).toBe(organization.id);
    expect((await readHasOne(member, "memberDetail"))?.readAttribute("extra_data")).toBe("Extra");
    expect(await memberIds(organization)).toContain(member.id);
    expect(await memberIds(newOrganization)).not.toContain(member.id);

    await assertNoDifference(
      () => memberDetailCount(member),
      null,
      async () => {
        await (member.association("organization") as SingularAssociation).writer(newOrganization);
        await member.save();
      },
    );
    expect((await readHasOne(member, "organization"))?.id).toBe(newOrganization.id);
    expect((await readHasOne(member, "memberDetail"))?.readAttribute("extra_data")).toBe("Extra");
    expect(await memberIds(organization)).not.toContain(member.id);
    expect(await memberIds(newOrganization)).toContain(member.id);
  });

  it("preloading has one through on belongs to", async () => {
    await MemberDetail.deleteAll();
    const member = members("groucho");
    expect(await readHasOne(member, "memberType")).not.toBeNull();
    const organization = organizations("nsa");
    const memberDetail = new MemberDetail({});
    await (member.association("memberDetail") as SingularAssociation).writer(memberDetail);
    await (member.association("organization") as SingularAssociation).writer(organization);
    await member.save();
    await member.reload();
    let loaded: any[] = [];
    await assertQueriesCount(3, async () => {
      loaded = await MemberDetail.all().includes(":memberType");
    });
    const newDetail = loaded[0];
    assertPredicate(newDetail.association("memberType"), (a: any) => a.isLoaded());
    await assertNoQueries(async () => {
      await readHasOne(newDetail, "memberType");
    });
  });

  it("save of record with loaded has one through", async () => {
    const member = members("groucho");
    const club = await readHasOne(member, "club");
    expect(await readHasOne(club, "sponsoredMember")).not.toBeNull();

    await assertNothingRaised(async () => {
      await (await Club.find(club.id)).saveBang();
      await (await Club.all().includes(":sponsoredMember").find(club.id)).saveBang();
    });

    await (await readHasOne(club, "sponsor")).destroy();

    await assertNothingRaised(async () => {
      await (await Club.find(club.id)).saveBang();
      await (await Club.all().includes(":sponsoredMember").find(club.id)).saveBang();
    });
  });

  it("through belongs to after destroy", async () => {
    const member = members("groucho");
    const memberDetail = new MemberDetail({ extra_data: "Extra" });
    await (member.association("memberDetail") as SingularAssociation).writer(memberDetail);
    await member.save();

    expect(await readHasOne(memberDetail, "memberType")).not.toBeNull();
    await memberDetail.destroy();
    await assertQueriesCount(1, async () => {
      await memberDetail.association("memberType").reload();
      expect(await readHasOne(memberDetail, "memberType")).not.toBeNull();
    });

    await (await readHasOne(memberDetail, "member")).destroy();
    await assertQueriesCount(1, async () => {
      await memberDetail.association("memberType").reload();
      expect(memberDetail.association("memberType").target).toBeNull();
    });
  });

  it("value is properly quoted", async () => {
    const minivan = await Minivan.find("m1");
    await assertNothingRaised(() => readHasOne(minivan, "dashboard"));
  });

  it("has one through polymorphic with primary key option", async () => {
    const david = authors("david");
    expect((await readHasOne(david, "essayCategory"))?.id).toBe(categories("general").id);

    let joined = await Author.joins(":essayCategory").where({
      "categories.id": categories("general").id,
    });
    expect(joined[0]?.id).toBe(authors("david").id);

    expect((await readHasOne(david, "essayOwner"))?.id).toBe(owners("blackbeard").id);

    joined = await Author.joins(":essayOwner").where("owners.name = 'blackbeard'");
    expect(joined[0]?.id).toBe(authors("david").id);
  });

  it("has one through with primary key option", async () => {
    const david = authors("david");
    expect((await readHasOne(david, "essayCategory_2"))?.id).toBe(categories("general").id);

    const joined = await Author.joins(":essayCategory_2").where({
      "categories.id": categories("general").id,
    });
    expect(joined[0]?.id).toBe(authors("david").id);
  });

  it("has one through with default scope on join model", async () => {
    const welcome = posts("welcome");
    const firstComment = ((await welcome.association("comments").loadTarget()) as any[])
      .slice()
      .sort((a: any, b: any) => Number(a.id) - Number(b.id))[0];
    const commentOnFirstPost = await readHasOne(authors("david"), "commentOnFirstPost");
    expect(commentOnFirstPost?.id).toBe(firstComment?.id);
  });

  it("has one through many raises exception", () => {
    expect(() => (members("groucho") as any).association("clubThroughMany")).toThrow(
      HasOneThroughCantAssociateThroughCollection,
    );
  });

  it("has one through polymorphic association", () => {
    const member = members("groucho");
    expect(() => (member as any).association("premiumClub")).toThrow(
      HasOneAssociationPolymorphicThroughError,
    );
  });

  it("has one through belongs to should update when the through foreign key changes", async () => {
    const minivan = minivans("cool_first");
    await readHasOne(minivan, "dashboard");
    const proxy = minivan.association("dashboard");
    assertNotPredicate(proxy, (p: any) => p.isStaleTarget());
    expect((await readHasOne(minivan, "dashboard"))?.id).toBe(dashboards("cool_first").id);

    minivan.speedometer_id = speedometers("second").id as string;

    assertPredicate(proxy, (p: any) => p.isStaleTarget());
    expect((await readHasOne(minivan, "dashboard"))?.id).toBe(dashboards("second").id);
  });

  it("has one through belongs to setting belongs to foreign key after nil target loaded", async () => {
    const minivan = new Minivan();
    await readHasOne(minivan, "dashboard");
    const proxy = minivan.association("dashboard");

    minivan.speedometer_id = speedometers("second").id as string;

    assertPredicate(proxy, (p: any) => p.isStaleTarget());
    expect((await readHasOne(minivan, "dashboard"))?.id).toBe(dashboards("second").id);
  });

  it("assigning has one through belongs to with new record owner", async () => {
    const minivan = new Minivan();
    const dashboard = dashboards("cool_first");
    await (minivan.association("dashboard") as SingularAssociation).writer(dashboard);
    expect(tgt(minivan, "dashboard")?.id).toBe(dashboard.id);
    const speedometer = await readHasOne(minivan, "speedometer");
    expect((await readHasOne(speedometer, "dashboard"))?.id).toBe(dashboard.id);
  });

  it("has one through with custom select on join model default scope", async () => {
    expect((await readHasOne(members("groucho"), "selectedClub"))?.id).toBe(
      clubs("boring_club").id,
    );
  });

  it("has one through relationship cannot have a counter cache", () => {
    expect(() => {
      // eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
      class Thing extends Base {
        static {
          this.hasOne("otherThing");
          this.hasOne("thing", { through: "otherThing", counterCache: true });
        }
      }
      // eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
      interface Thing {
        get otherThing(): Base | null | Promise<Base | null>;
        set otherThing(value: Base | null);
        get thing(): Base | null | Promise<Base | null>;
        set thing(value: Base | null);
      }
      constSet(TopLevel, "Thing", Thing);
      DescendantsTracker.registerSubclass(Base, Thing);
      void Thing;
    }).toThrow(ArgumentError);
  });

  it("has one through do not cache association reader if the though method has default scopes", async () => {
    try {
      const customer = await Customer.create({});
      const carrier = await Carrier.create({});
      const customerCarrier = await CustomerCarrier.create({
        customer_id: customer.id,
        carrier_id: carrier.id,
      });
      const account = await ShopAccount.create({ customer_carrier_id: customerCarrier.id });

      (CustomerCarrier as any).currentCustomer = customer;

      expect((await readHasOne(account, "carrier"))?.id).toBe(carrier.id);

      (CustomerCarrier as any).currentCustomer = null;

      const otherCarrier = await Carrier.create({});
      const otherCustomer = await Customer.create({});
      const otherCustomerCarrier = await CustomerCarrier.create({
        customer_id: otherCustomer.id,
        carrier_id: otherCarrier.id,
      });
      const otherAccount = await ShopAccount.create({
        customer_carrier_id: otherCustomerCarrier.id,
      });

      expect((await readHasOne(otherAccount, "carrier"))?.id).toBe(otherCarrier.id);
    } finally {
      (CustomerCarrier as any).currentCustomer = null;
    }
  });

  it("loading cpk association with unpersisted owner", async () => {
    const order = await CpkOrder.create({ shop_id: 1 });
    const book = new CpkBookWithOrderAgreements({ id: [1, 2], order });
    const orderAgreement = await CpkOrderAgreement.create({ order });
    expect((await readHasOne(book, "orderAgreement"))?.id).toBe(orderAgreement.id);
  });

  it("cpk stale target", async () => {
    const order = await CpkOrder.create({ shop_id: 1 });
    const book = await CpkBookWithOrderAgreements.create({ id: [1, 2], order });
    await CpkOrderAgreement.create({ order });

    await readHasOne(book, "orderAgreement");
    await (book.association("order") as SingularAssociation).writer(new CpkOrder());
    assertPredicate(book.association("orderAgreement"), (a: any) => a.isStaleTarget());
  });
});

describe("DeprecatedHasOneThroughAssociationsTest", () => {
  fixtures(["authors", "authorAddresses"]);

  const model = DATSAuthor;
  let author: DATSAuthor;

  beforeEach(() => {
    author = new model();
  });

  it("the has_one itself is deprecated", async () => {
    await assertNotDeprecatedAssociation("comment", { model }, () => author.comment);

    await assertDeprecatedAssociation(
      "deprecatedHasOneThrough",
      { model, context: contextForMethod("deprecatedHasOneThrough") },
      () => author.deprecatedHasOneThrough,
    );
  });

  it("the through association is deprecated", async () => {
    await assertDeprecatedAssociation(
      "deprecatedPost",
      { model, context: contextForThrough("deprecatedThrough1", { model }) },
      () => author.deprecatedThrough1,
    );
  });

  it("the source association is deprecated", async () => {
    await assertDeprecatedAssociation(
      "deprecatedComment",
      { model: DATSPost, context: contextForThrough("deprecatedSource1", { model }) },
      () => author.deprecatedSource1,
    );
  });

  it("all deprecated", async () => {
    await assertDeprecatedAssociation(
      "deprecatedAll1",
      { model, context: contextForMethod("deprecatedAll1") },
      () => author.deprecatedAll1,
    );

    await assertDeprecatedAssociation(
      "deprecatedPost",
      { model, context: contextForThrough("deprecatedAll1", { model }) },
      () => author.deprecatedAll1,
    );

    await assertDeprecatedAssociation(
      "deprecatedComment",
      { model: DATSPost, context: contextForThrough("deprecatedAll1", { model }) },
      () => author.deprecatedAll1,
    );
  });

  it("deprecated nested association", async () => {
    await assertDeprecatedAssociation(
      "deprecatedAuthorFavorite",
      { model, context: contextForThrough("deprecatedNested1", { model }) },
      () => author.deprecatedNested1,
    );
  });
});
