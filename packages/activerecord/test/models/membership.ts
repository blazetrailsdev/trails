import { DescendantsTracker } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Relation } from "../../lib/relation.js";
import type { Time as RubyTime } from "@blazetrails/date";
import type { Club } from "./club.js";
import type { Member, SimpleMember } from "./member.js";
import type { Sponsor } from "./sponsor.js";
import { Base } from "../../lib/base.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class Membership extends Base {
  declare isMembership: () => boolean;
  declare membershipBang: () => Promise<true | undefined>;
  declare static membership: () => Relation<Membership>;
  declare static notMembership: () => Relation<Membership>;
  declare isCurrentMembership: () => boolean;
  declare currentMembershipBang: () => Promise<true | undefined>;
  declare static currentMembership: () => Relation<Membership>;
  declare static notCurrentMembership: () => Relation<Membership>;
  declare isSuperMembership: () => boolean;
  declare superMembershipBang: () => Promise<true | undefined>;
  declare static superMembership: () => Relation<Membership>;
  declare static notSuperMembership: () => Relation<Membership>;
  declare isSelectedMembership: () => boolean;
  declare selectedMembershipBang: () => Promise<true | undefined>;
  declare static selectedMembership: () => Relation<Membership>;
  declare static notSelectedMembership: () => Relation<Membership>;
  declare isTenantMembership: () => boolean;
  declare tenantMembershipBang: () => Promise<true | undefined>;
  declare static tenantMembership: () => Relation<Membership>;
  declare static notTenantMembership: () => Relation<Membership>;
  declare club_id: number;
  declare created_at: RubyTime | Temporal.PlainDateTime;
  declare favorite: boolean | null;
  declare joined_on: RubyTime | Temporal.PlainDateTime;
  declare member_id: number;
  declare "type":
    | "Membership"
    | "CurrentMembership"
    | "SuperMembership"
    | "SelectedMembership"
    | "TenantMembership"
    | null;
  declare updated_at: RubyTime | Temporal.PlainDateTime;

  static {
    this.enum("type", [
      "Membership",
      "CurrentMembership",
      "SuperMembership",
      "SelectedMembership",
      "TenantMembership",
    ]);
    this.inheritanceColumn = "type";
    this.belongsTo("member");
    this.belongsTo("club");
    this.hasOne("sponsor", { through: "club" });

    this.belongsTo("simpleMember", { foreignKey: "member_id" });
  }
}
constSet(TopLevel, "Membership", Membership);
DescendantsTracker.registerSubclass(Base, Membership);
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface Membership {
  get member(): Member | null | Promise<Member | null>;
  set member(value: Member | null);
  get club(): Club | null | Promise<Club | null>;
  set club(value: Club | null);
  get sponsor(): Sponsor | null | Promise<Sponsor | null>;
  set sponsor(value: Sponsor | null);
  get simpleMember(): SimpleMember | null | Promise<SimpleMember | null>;
  set simpleMember(value: SimpleMember | null);
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class CurrentMembership extends Membership {
  static {
    constSet(TopLevel, "CurrentMembership", CurrentMembership);
    DescendantsTracker.registerSubclass(Membership, CurrentMembership);
    this.belongsTo("member");
    this.belongsTo("club", { inverseOf: "membership" });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface CurrentMembership {
  get member(): Member | null | Promise<Member | null>;
  set member(value: Member | null);
  get club(): Club | null | Promise<Club | null>;
  set club(value: Club | null);
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class SuperMembership extends Membership {
  static {
    constSet(TopLevel, "SuperMembership", SuperMembership);
    DescendantsTracker.registerSubclass(Membership, SuperMembership);
    this.belongsTo("member", function () {
      return this.order("members.id DESC");
    });
    this.belongsTo("club");
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface SuperMembership {
  get member(): Member | null | Promise<Member | null>;
  set member(value: Member | null);
  get club(): Club | null | Promise<Club | null>;
  set club(value: Club | null);
}

export class SelectedMembership extends Membership {
  static {
    constSet(TopLevel, "SelectedMembership", SelectedMembership);
    DescendantsTracker.registerSubclass(Membership, SelectedMembership);
    this.defaultScope(function () {
      return this.select("'1' as foo");
    });
  }
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class TenantMembership extends Membership {
  static currentMember: any = null;

  static {
    constSet(TopLevel, "TenantMembership", TenantMembership);
    DescendantsTracker.registerSubclass(Membership, TenantMembership);
    this.belongsTo("member");
    this.belongsTo("club");
    this.defaultScope(function () {
      if (TenantMembership.currentMember) {
        return this.where({ member: TenantMembership.currentMember });
      }
      return this.all();
    });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface TenantMembership {
  get member(): Member | null | Promise<Member | null>;
  set member(value: Member | null);
  get club(): Club | null | Promise<Club | null>;
  set club(value: Club | null);
}
