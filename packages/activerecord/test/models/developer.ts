import { DescendantsTracker, type TimeWithZone } from "@blazetrails/activesupport";
import type { AssociationProxy } from "../../lib/associations/collection-proxy.js";
import type { Time as RubyTime } from "@blazetrails/date";
import type { Comment } from "./comment.js";
import type { Company } from "./company.js";
import type { Computer } from "./computer.js";
import type { Contract } from "./contract.js";
import type { Firm } from "./company.js";
import type { Mentor } from "./mentor.js";
import type { Project } from "./project.js";
import type { Rating } from "./rating.js";
import type { Ship } from "./ship.js";
import type { SpecialContract } from "./contract.js";
import type { SpecialProject } from "./project.js";
import { StringType } from "@blazetrails/activemodel";
import { Base, type PrimaryKeyValue } from "../../lib/base.js";
import * as Type from "../../lib/type.js";
import type { Relation } from "../../lib/relation.js";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Range } from "@blazetrails/ruby-compat/range";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class Developer extends Base {
  declare updated_at: TimeWithZone | RubyTime;
  declare projects: AssociationProxy<Project>;
  declare sharedComputers: AssociationProxy<Computer>;
  declare computers: AssociationProxy<Computer>;
  declare projectsExtendedByName: AssociationProxy<Project>;
  declare projectsExtendedByNameTwice: AssociationProxy<Project>;
  declare projectsExtendedByNameAndBlock: AssociationProxy<Project>;
  declare strictLoadingProjects: AssociationProxy<Project>;
  declare specialProjects: AssociationProxy<SpecialProject>;
  declare symSpecialProjects: AssociationProxy<SpecialProject>;
  declare auditLogs: AssociationProxy<AuditLog>;
  declare requiredAuditLogs: AssociationProxy<AuditLogRequired>;
  declare strictLoadingAuditLogs: AssociationProxy<AuditLog>;
  declare strictLoadingOptAuditLogs: AssociationProxy<AuditLog>;
  declare contracts: AssociationProxy<Contract>;
  declare firms: AssociationProxy<Firm>;
  declare comments: AssociationProxy<Comment>;
  declare ratings: AssociationProxy<Rating>;
  declare contractedProjects: AssociationProxy<Project>;
  declare static jamises: () => Relation<Developer>;
  declare last_name: unknown;
  declare firm_id: number;
  declare first_name: string;
  declare legacy_created_at: RubyTime | Temporal.PlainDateTime;
  declare created_at: RubyTime | Temporal.PlainDateTime;
  declare legacy_created_on: RubyTime | Temporal.PlainDateTime;
  declare legacy_updated_at: RubyTime | Temporal.PlainDateTime;
  declare legacy_updated_on: RubyTime | Temporal.PlainDateTime;
  declare mentor_id: number;
  declare mentor: Mentor | null;
  declare name: string;
  declare salary: number | null;

  static instanceCount: number | undefined;

  declare static ProjectsAssociationExtension: Record<string, unknown>;

  static ProjectsAssociationExtension2 = {
    async findLeastRecent(this: Relation<Base>) {
      return this.order("id ASC").first();
    },
  };

  static {
    this.ignoredColumns = ["first_name", "last_name"];

    this.aliasAttribute("created_at", "legacy_created_at");
    this.aliasAttribute("updated_at", "legacy_updated_at");
    this.aliasAttribute("created_on", "legacy_created_on");
    this.aliasAttribute("updated_on", "legacy_updated_on");

    this.hasAndBelongsToMany(
      "projects",
      null,
      { joinTable: "developers_projects", associationForeignKey: "project_id" },
      (mod) => {
        mod.findMostRecent = async function (this: Relation<Base>) {
          return this.order("id DESC").first();
        };
      },
    );

    this.belongsTo("mentor");
    this.belongsTo("strictLoadingMentor", {
      strictLoading: true,
      foreignKey: "mentor_id",
      className: "Mentor",
    });
    this.belongsTo("strictLoadingOffMentor", {
      strictLoading: false,
      foreignKey: "mentor_id",
      className: "Mentor",
    });
    this.acceptsNestedAttributesFor("projects");

    this.hasAndBelongsToMany("sharedComputers", { className: "Computer" });
    this.hasMany("computers", { foreignKey: "developer" });

    this.hasAndBelongsToMany(
      "projectsExtendedByName",
      function () {
        return this.extending(Developer.ProjectsAssociationExtension);
      },
      {
        className: "Project",
        joinTable: "developers_projects",
        associationForeignKey: "project_id",
      },
    );

    this.hasAndBelongsToMany(
      "projectsExtendedByNameTwice",
      function (this: any) {
        return this.extending(
          Developer.ProjectsAssociationExtension,
          Developer.ProjectsAssociationExtension2,
        );
      },
      {
        className: "Project",
        joinTable: "developers_projects",
        associationForeignKey: "project_id",
      },
    );

    this.hasAndBelongsToMany(
      "projectsExtendedByNameAndBlock",
      function () {
        return this.extending(Developer.ProjectsAssociationExtension);
      },
      {
        className: "Project",
        joinTable: "developers_projects",
        associationForeignKey: "project_id",
      },
      (mod) => {
        mod.findLeastRecent = async function (this: Relation<Base>) {
          return this.order("id ASC").first();
        };
      },
    );

    this.hasAndBelongsToMany("strictLoadingProjects", {
      joinTable: "developers_projects",
      associationForeignKey: "project_id",
      className: "Project",
      strictLoading: true,
    });

    this.hasAndBelongsToMany("specialProjects", {
      joinTable: "developers_projects",
      associationForeignKey: "project_id",
    });
    this.hasAndBelongsToMany("symSpecialProjects", {
      joinTable: "developers_projects",
      associationForeignKey: "project_id",
      className: "SpecialProject",
    });

    this.hasMany("auditLogs");
    this.hasMany("requiredAuditLogs", { className: "AuditLogRequired" });
    this.hasMany(
      "strictLoadingAuditLogs",
      function () {
        return this.strictLoading();
      },
      { className: "AuditLog" },
    );
    this.hasMany("strictLoadingOptAuditLogs", { strictLoading: true, className: "AuditLog" });
    this.hasMany("contracts");
    this.hasMany("firms", { through: "contracts", source: "firm" });
    this.hasMany("comments", function (developer: any) {
      return this.where({ body: `I'm ${developer.name}` });
    });
    this.hasMany("ratings", { through: "comments" });

    this.hasOne("ship", { dependent: "nullify" });
    this.hasOne("strictLoadingShip", { strictLoading: true, className: "Ship" });

    this.belongsTo("firm");
    this.hasMany("contractedProjects", { className: "Project" });

    this.scope("jamises", function () {
      return this.where({ name: "Jamis" });
    });

    this.validatesInclusionOf("salary", { in: new Range(50000, 200000) });
    this.validates("name", { length: { in: new Range(3, 20) } });

    this.beforeCreate(async function (developer: Developer) {
      developer.auditLogs.build({ message: "Computer created" });
    });

    this.attribute("last_name");

    this.afterFind(function (this: Developer) {
      Developer.instanceCount = (Developer.instanceCount ?? 0) + 1;
    });
  }

  static target() {
    return "__target__";
  }

  set log(message: string) {
    this.auditLogs.build({ message });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface Developer {
  get created_on(): RubyTime | Temporal.PlainDateTime;
  set created_on(value: unknown);
  created_onPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_onChange(): [RubyTime | Temporal.PlainDateTime, RubyTime | Temporal.PlainDateTime] | null;
  created_onWillChange(): unknown;
  created_onWas(): RubyTime | Temporal.PlainDateTime;
  created_onPreviousChange():
    | [RubyTime | Temporal.PlainDateTime, RubyTime | Temporal.PlainDateTime]
    | null;
  created_onPreviouslyWas(): RubyTime | Temporal.PlainDateTime;
  restoreCreated_on(): void;
  clearCreated_onChange(): void;
  isSavedChangeToCreated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToCreated_on():
    | [RubyTime | Temporal.PlainDateTime, RubyTime | Temporal.PlainDateTime]
    | null;
  created_onBeforeLastSave(): RubyTime | Temporal.PlainDateTime;
  isWillSaveChangeToCreated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_onChangeToBeSaved():
    | [RubyTime | Temporal.PlainDateTime, RubyTime | Temporal.PlainDateTime]
    | null;
  created_onInDatabase(): RubyTime | Temporal.PlainDateTime;
  get updated_on(): RubyTime | Temporal.PlainDateTime;
  set updated_on(value: unknown);
  updated_onPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_onChange(): [RubyTime | Temporal.PlainDateTime, RubyTime | Temporal.PlainDateTime] | null;
  updated_onWillChange(): unknown;
  updated_onWas(): RubyTime | Temporal.PlainDateTime;
  updated_onPreviousChange():
    | [RubyTime | Temporal.PlainDateTime, RubyTime | Temporal.PlainDateTime]
    | null;
  updated_onPreviouslyWas(): RubyTime | Temporal.PlainDateTime;
  restoreUpdated_on(): void;
  clearUpdated_onChange(): void;
  isSavedChangeToUpdated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToUpdated_on():
    | [RubyTime | Temporal.PlainDateTime, RubyTime | Temporal.PlainDateTime]
    | null;
  updated_onBeforeLastSave(): RubyTime | Temporal.PlainDateTime;
  isWillSaveChangeToUpdated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_onChangeToBeSaved():
    | [RubyTime | Temporal.PlainDateTime, RubyTime | Temporal.PlainDateTime]
    | null;
  updated_onInDatabase(): RubyTime | Temporal.PlainDateTime;
  constructor: typeof Developer;
}

constSet(TopLevel, "Developer", Developer);
DescendantsTracker.registerSubclass(Base, Developer);
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface Developer {
  get mentor(): Mentor | null | Promise<Mentor | null>;
  set mentor(value: Mentor | null);
  get strictLoadingMentor(): Mentor | null | Promise<Mentor | null>;
  set strictLoadingMentor(value: Mentor | null);
  get strictLoadingOffMentor(): Mentor | null | Promise<Mentor | null>;
  set strictLoadingOffMentor(value: Mentor | null);
  get ship(): Ship | null | Promise<Ship | null>;
  set ship(value: Ship | null);
  get strictLoadingShip(): Ship | null | Promise<Ship | null>;
  set strictLoadingShip(value: Ship | null);
  get firm(): Firm | null | Promise<Firm | null>;
  set firm(value: Firm | null);
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class SubDeveloper extends Developer {}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface SubDeveloper {
  constructor: typeof SubDeveloper;
}

constSet(TopLevel, "SubDeveloper", SubDeveloper);
DescendantsTracker.registerSubclass(Developer, SubDeveloper);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class SpecialDeveloper extends Base {
  declare specialContracts: AssociationProxy<SpecialContract>;

  static {
    this.tableName = "developers";
    this.hasMany("specialContracts", { foreignKey: "developer_id" });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface SpecialDeveloper {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_at(): TimeWithZone | RubyTime;
  set legacy_updated_at(value: TimeWithZone | RubyTime | string);
  legacy_updated_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atWillChange(): unknown;
  legacy_updated_atWas(): TimeWithZone | RubyTime;
  legacy_updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_at(): void;
  clearLegacy_updated_atChange(): void;
  isSavedChangeToLegacy_updated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get name(): string;
  set name(value: string | number | boolean);
  namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChange(): [string, string] | null;
  nameWillChange(): unknown;
  nameWas(): string;
  namePreviousChange(): [string, string] | null;
  namePreviouslyWas(): string;
  restoreName(): void;
  clearNameChange(): void;
  isSavedChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToName(): [string, string] | null;
  nameBeforeLastSave(): string;
  isWillSaveChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChangeToBeSaved(): [string, string] | null;
  nameInDatabase(): string;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  constructor: typeof SpecialDeveloper;
}

constSet(TopLevel, "SpecialDeveloper", SpecialDeveloper);
DescendantsTracker.registerSubclass(Base, SpecialDeveloper);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class SymbolIgnoredDeveloper extends Base {
  declare last_name: unknown;

  static {
    this.tableName = "developers";
    this.ignoredColumns = ["first_name", "last_name"];
    this.attribute("last_name");
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface SymbolIgnoredDeveloper {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_at(): TimeWithZone | RubyTime;
  set legacy_updated_at(value: TimeWithZone | RubyTime | string);
  legacy_updated_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atWillChange(): unknown;
  legacy_updated_atWas(): TimeWithZone | RubyTime;
  legacy_updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_at(): void;
  clearLegacy_updated_atChange(): void;
  isSavedChangeToLegacy_updated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get name(): string;
  set name(value: string | number | boolean);
  namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChange(): [string, string] | null;
  nameWillChange(): unknown;
  nameWas(): string;
  namePreviousChange(): [string, string] | null;
  namePreviouslyWas(): string;
  restoreName(): void;
  clearNameChange(): void;
  isSavedChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToName(): [string, string] | null;
  nameBeforeLastSave(): string;
  isWillSaveChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChangeToBeSaved(): [string, string] | null;
  nameInDatabase(): string;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  constructor: typeof SymbolIgnoredDeveloper;
}

constSet(TopLevel, "SymbolIgnoredDeveloper", SymbolIgnoredDeveloper);
DescendantsTracker.registerSubclass(Base, SymbolIgnoredDeveloper);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class AuditLog extends Base {
  declare developer_id: number;
  declare message: string;
  declare unvalidated_developer_id: number;

  static {
    this.belongsTo("developer", { validate: true });
    this.belongsTo("unvalidatedDeveloper", { className: "Developer" });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface AuditLog {
  constructor: typeof AuditLog;
}

constSet(TopLevel, "AuditLog", AuditLog);
DescendantsTracker.registerSubclass(Base, AuditLog);
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface AuditLog {
  get developer(): Developer | null | Promise<Developer | null>;
  set developer(value: Developer | null);
  get unvalidatedDeveloper(): Developer | null | Promise<Developer | null>;
  set unvalidatedDeveloper(value: Developer | null);
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class AuditLogRequired extends Base {
  static {
    this.tableName = "audit_logs";
    this.belongsTo("developer", { required: true });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface AuditLogRequired {
  get developer_id(): PrimaryKeyValue;
  set developer_id(value: PrimaryKeyValue);
  developer_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  developer_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  developer_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  developer_idWillChange(): unknown;
  developer_idWas(): PrimaryKeyValue;
  developer_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  developer_idPreviouslyWas(): PrimaryKeyValue;
  restoreDeveloper_id(): void;
  clearDeveloper_idChange(): void;
  isSavedChangeToDeveloper_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToDeveloper_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  developer_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToDeveloper_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  developer_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  developer_idInDatabase(): PrimaryKeyValue;
  get message(): string;
  set message(value: string | number | boolean);
  messagePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  messageChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  messageChange(): [string, string] | null;
  messageWillChange(): unknown;
  messageWas(): string;
  messagePreviousChange(): [string, string] | null;
  messagePreviouslyWas(): string;
  restoreMessage(): void;
  clearMessageChange(): void;
  isSavedChangeToMessage(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMessage(): [string, string] | null;
  messageBeforeLastSave(): string;
  isWillSaveChangeToMessage(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  messageChangeToBeSaved(): [string, string] | null;
  messageInDatabase(): string;
  get unvalidated_developer_id(): PrimaryKeyValue;
  set unvalidated_developer_id(value: PrimaryKeyValue);
  unvalidated_developer_idPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  unvalidated_developer_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  unvalidated_developer_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  unvalidated_developer_idWillChange(): unknown;
  unvalidated_developer_idWas(): PrimaryKeyValue;
  unvalidated_developer_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  unvalidated_developer_idPreviouslyWas(): PrimaryKeyValue;
  restoreUnvalidated_developer_id(): void;
  clearUnvalidated_developer_idChange(): void;
  isSavedChangeToUnvalidated_developer_id(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  savedChangeToUnvalidated_developer_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  unvalidated_developer_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToUnvalidated_developer_id(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  unvalidated_developer_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  unvalidated_developer_idInDatabase(): PrimaryKeyValue;
  constructor: typeof AuditLogRequired;
}

constSet(TopLevel, "AuditLogRequired", AuditLogRequired);
DescendantsTracker.registerSubclass(Base, AuditLogRequired);
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface AuditLogRequired {
  get developer(): Developer | null | Promise<Developer | null>;
  set developer(value: Developer | null);
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class DeveloperWithBeforeDestroyRaise extends Base {
  declare projects: AssociationProxy<Project>;

  static {
    this.tableName = "developers";
    this.hasAndBelongsToMany("projects", {
      joinTable: "developers_projects",
      foreignKey: "developer_id",
    });
    this.beforeDestroy(async function (developer: DeveloperWithBeforeDestroyRaise) {
      const projects = await developer.projects;
      if (projects.length === 0) throw new RuntimeError("unhandled exception");
    });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface DeveloperWithBeforeDestroyRaise {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_at(): TimeWithZone | RubyTime;
  set legacy_updated_at(value: TimeWithZone | RubyTime | string);
  legacy_updated_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atWillChange(): unknown;
  legacy_updated_atWas(): TimeWithZone | RubyTime;
  legacy_updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_at(): void;
  clearLegacy_updated_atChange(): void;
  isSavedChangeToLegacy_updated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get name(): string;
  set name(value: string | number | boolean);
  namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChange(): [string, string] | null;
  nameWillChange(): unknown;
  nameWas(): string;
  namePreviousChange(): [string, string] | null;
  namePreviouslyWas(): string;
  restoreName(): void;
  clearNameChange(): void;
  isSavedChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToName(): [string, string] | null;
  nameBeforeLastSave(): string;
  isWillSaveChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChangeToBeSaved(): [string, string] | null;
  nameInDatabase(): string;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  constructor: typeof DeveloperWithBeforeDestroyRaise;
}

constSet(TopLevel, "DeveloperWithBeforeDestroyRaise", DeveloperWithBeforeDestroyRaise);
DescendantsTracker.registerSubclass(Base, DeveloperWithBeforeDestroyRaise);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class DeveloperWithSelect extends Base {
  static {
    this.tableName = "developers";
    this.defaultScope(function () {
      return this.select("name");
    });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface DeveloperWithSelect {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_at(): TimeWithZone | RubyTime;
  set legacy_updated_at(value: TimeWithZone | RubyTime | string);
  legacy_updated_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atWillChange(): unknown;
  legacy_updated_atWas(): TimeWithZone | RubyTime;
  legacy_updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_at(): void;
  clearLegacy_updated_atChange(): void;
  isSavedChangeToLegacy_updated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get name(): string;
  set name(value: string | number | boolean);
  namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChange(): [string, string] | null;
  nameWillChange(): unknown;
  nameWas(): string;
  namePreviousChange(): [string, string] | null;
  namePreviouslyWas(): string;
  restoreName(): void;
  clearNameChange(): void;
  isSavedChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToName(): [string, string] | null;
  nameBeforeLastSave(): string;
  isWillSaveChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChangeToBeSaved(): [string, string] | null;
  nameInDatabase(): string;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  constructor: typeof DeveloperWithSelect;
}

constSet(TopLevel, "DeveloperWithSelect", DeveloperWithSelect);
DescendantsTracker.registerSubclass(Base, DeveloperWithSelect);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class DeveloperwithDefaultMentorScopeNot extends Base {
  static {
    this.tableName = "developers";
    this.defaultScope(function () {
      return this.where({ mentor_id: 1 });
    });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface DeveloperwithDefaultMentorScopeNot {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_at(): TimeWithZone | RubyTime;
  set legacy_updated_at(value: TimeWithZone | RubyTime | string);
  legacy_updated_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atWillChange(): unknown;
  legacy_updated_atWas(): TimeWithZone | RubyTime;
  legacy_updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_at(): void;
  clearLegacy_updated_atChange(): void;
  isSavedChangeToLegacy_updated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get name(): string;
  set name(value: string | number | boolean);
  namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChange(): [string, string] | null;
  nameWillChange(): unknown;
  nameWas(): string;
  namePreviousChange(): [string, string] | null;
  namePreviouslyWas(): string;
  restoreName(): void;
  clearNameChange(): void;
  isSavedChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToName(): [string, string] | null;
  nameBeforeLastSave(): string;
  isWillSaveChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChangeToBeSaved(): [string, string] | null;
  nameInDatabase(): string;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  constructor: typeof DeveloperwithDefaultMentorScopeNot;
}

constSet(TopLevel, "DeveloperwithDefaultMentorScopeNot", DeveloperwithDefaultMentorScopeNot);
DescendantsTracker.registerSubclass(Base, DeveloperwithDefaultMentorScopeNot);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class DeveloperWithDefaultMentorScopeAllQueries extends Base {
  static {
    this.tableName = "developers";
    this.defaultScope(
      function () {
        return this.where({ mentor_id: 1 });
      },
      { allQueries: true },
    );
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface DeveloperWithDefaultMentorScopeAllQueries {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_at(): TimeWithZone | RubyTime;
  set legacy_updated_at(value: TimeWithZone | RubyTime | string);
  legacy_updated_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atWillChange(): unknown;
  legacy_updated_atWas(): TimeWithZone | RubyTime;
  legacy_updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_at(): void;
  clearLegacy_updated_atChange(): void;
  isSavedChangeToLegacy_updated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get name(): string;
  set name(value: string | number | boolean);
  namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChange(): [string, string] | null;
  nameWillChange(): unknown;
  nameWas(): string;
  namePreviousChange(): [string, string] | null;
  namePreviouslyWas(): string;
  restoreName(): void;
  clearNameChange(): void;
  isSavedChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToName(): [string, string] | null;
  nameBeforeLastSave(): string;
  isWillSaveChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChangeToBeSaved(): [string, string] | null;
  nameInDatabase(): string;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  constructor: typeof DeveloperWithDefaultMentorScopeAllQueries;
}

constSet(
  TopLevel,
  "DeveloperWithDefaultMentorScopeAllQueries",
  DeveloperWithDefaultMentorScopeAllQueries,
);
DescendantsTracker.registerSubclass(Base, DeveloperWithDefaultMentorScopeAllQueries);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class DeveloperWithDefaultNilableFirmScopeAllQueries extends Base {
  static {
    this.tableName = "developers";
    const firmId: number | null = null;
    this.defaultScope(
      function () {
        return firmId != null ? this.where({ firm_id: firmId }) : this;
      },
      { allQueries: true },
    );
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface DeveloperWithDefaultNilableFirmScopeAllQueries {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_at(): TimeWithZone | RubyTime;
  set legacy_updated_at(value: TimeWithZone | RubyTime | string);
  legacy_updated_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atWillChange(): unknown;
  legacy_updated_atWas(): TimeWithZone | RubyTime;
  legacy_updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_at(): void;
  clearLegacy_updated_atChange(): void;
  isSavedChangeToLegacy_updated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get name(): string;
  set name(value: string | number | boolean);
  namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChange(): [string, string] | null;
  nameWillChange(): unknown;
  nameWas(): string;
  namePreviousChange(): [string, string] | null;
  namePreviouslyWas(): string;
  restoreName(): void;
  clearNameChange(): void;
  isSavedChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToName(): [string, string] | null;
  nameBeforeLastSave(): string;
  isWillSaveChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChangeToBeSaved(): [string, string] | null;
  nameInDatabase(): string;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  constructor: typeof DeveloperWithDefaultNilableFirmScopeAllQueries;
}

constSet(
  TopLevel,
  "DeveloperWithDefaultNilableFirmScopeAllQueries",
  DeveloperWithDefaultNilableFirmScopeAllQueries,
);
DescendantsTracker.registerSubclass(Base, DeveloperWithDefaultNilableFirmScopeAllQueries);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class DeveloperWithIncludedMentorDefaultScopeNotAllQueriesAndDefaultScopeFirmWithAllQueries extends Base {
  static {
    this.tableName = "developers";
    this.defaultScope(function () {
      return this.where({ mentor_id: 1 });
    });
    const firmId = 10;
    this.defaultScope(
      function () {
        return firmId != null ? this.where({ firm_id: firmId }) : this;
      },
      { allQueries: true },
    );
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface DeveloperWithIncludedMentorDefaultScopeNotAllQueriesAndDefaultScopeFirmWithAllQueries {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_at(): TimeWithZone | RubyTime;
  set legacy_updated_at(value: TimeWithZone | RubyTime | string);
  legacy_updated_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atWillChange(): unknown;
  legacy_updated_atWas(): TimeWithZone | RubyTime;
  legacy_updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_at(): void;
  clearLegacy_updated_atChange(): void;
  isSavedChangeToLegacy_updated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get name(): string;
  set name(value: string | number | boolean);
  namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChange(): [string, string] | null;
  nameWillChange(): unknown;
  nameWas(): string;
  namePreviousChange(): [string, string] | null;
  namePreviouslyWas(): string;
  restoreName(): void;
  clearNameChange(): void;
  isSavedChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToName(): [string, string] | null;
  nameBeforeLastSave(): string;
  isWillSaveChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChangeToBeSaved(): [string, string] | null;
  nameInDatabase(): string;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  constructor: typeof DeveloperWithIncludedMentorDefaultScopeNotAllQueriesAndDefaultScopeFirmWithAllQueries;
}

constSet(
  TopLevel,
  "DeveloperWithIncludedMentorDefaultScopeNotAllQueriesAndDefaultScopeFirmWithAllQueries",
  DeveloperWithIncludedMentorDefaultScopeNotAllQueriesAndDefaultScopeFirmWithAllQueries,
);
DescendantsTracker.registerSubclass(
  Base,
  DeveloperWithIncludedMentorDefaultScopeNotAllQueriesAndDefaultScopeFirmWithAllQueries,
);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class DeveloperWithIncludes extends Base {
  declare auditLogs: AssociationProxy<AuditLog>;

  static {
    this.tableName = "developers";
    this.hasMany("auditLogs", { foreignKey: "developer_id" });
    this.defaultScope(function () {
      return this.includes(":auditLogs");
    });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface DeveloperWithIncludes {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_at(): TimeWithZone | RubyTime;
  set legacy_updated_at(value: TimeWithZone | RubyTime | string);
  legacy_updated_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atWillChange(): unknown;
  legacy_updated_atWas(): TimeWithZone | RubyTime;
  legacy_updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_at(): void;
  clearLegacy_updated_atChange(): void;
  isSavedChangeToLegacy_updated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get name(): string;
  set name(value: string | number | boolean);
  namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChange(): [string, string] | null;
  nameWillChange(): unknown;
  nameWas(): string;
  namePreviousChange(): [string, string] | null;
  namePreviouslyWas(): string;
  restoreName(): void;
  clearNameChange(): void;
  isSavedChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToName(): [string, string] | null;
  nameBeforeLastSave(): string;
  isWillSaveChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChangeToBeSaved(): [string, string] | null;
  nameInDatabase(): string;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  constructor: typeof DeveloperWithIncludes;
}

constSet(TopLevel, "DeveloperWithIncludes", DeveloperWithIncludes);
DescendantsTracker.registerSubclass(Base, DeveloperWithIncludes);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class DeveloperFilteredOnJoins extends Base {
  declare projects: AssociationProxy<Project>;

  static {
    this.tableName = "developers";
    this.hasAndBelongsToMany(
      "projects",
      function () {
        return this.order("projects.id");
      },
      {
        foreignKey: "developer_id",
        joinTable: "developers_projects",
      },
    );
    this.defaultScope(function () {
      return this.joins(":projects").where({ projects: { name: "Active Controller" } });
    });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface DeveloperFilteredOnJoins {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_at(): TimeWithZone | RubyTime;
  set legacy_updated_at(value: TimeWithZone | RubyTime | string);
  legacy_updated_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atWillChange(): unknown;
  legacy_updated_atWas(): TimeWithZone | RubyTime;
  legacy_updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_at(): void;
  clearLegacy_updated_atChange(): void;
  isSavedChangeToLegacy_updated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get name(): string;
  set name(value: string | number | boolean);
  namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChange(): [string, string] | null;
  nameWillChange(): unknown;
  nameWas(): string;
  namePreviousChange(): [string, string] | null;
  namePreviouslyWas(): string;
  restoreName(): void;
  clearNameChange(): void;
  isSavedChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToName(): [string, string] | null;
  nameBeforeLastSave(): string;
  isWillSaveChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChangeToBeSaved(): [string, string] | null;
  nameInDatabase(): string;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  constructor: typeof DeveloperFilteredOnJoins;
}

constSet(TopLevel, "DeveloperFilteredOnJoins", DeveloperFilteredOnJoins);
DescendantsTracker.registerSubclass(Base, DeveloperFilteredOnJoins);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class DeveloperOrderedBySalary extends Base {
  declare static byName: () => Relation<DeveloperOrderedBySalary>;

  static {
    this.tableName = "developers";
    this.aliasAttribute("created_at", "legacy_created_at");
    this.aliasAttribute("updated_at", "legacy_updated_at");
    this.aliasAttribute("created_on", "legacy_created_on");
    this.aliasAttribute("updated_on", "legacy_updated_on");
    this.defaultScope(function () {
      return this.order("salary DESC");
    });
    this.scope("byName", function () {
      return this.order("name DESC");
    });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface DeveloperOrderedBySalary {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_at(): TimeWithZone | RubyTime;
  set legacy_updated_at(value: TimeWithZone | RubyTime | string);
  legacy_updated_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atWillChange(): unknown;
  legacy_updated_atWas(): TimeWithZone | RubyTime;
  legacy_updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_at(): void;
  clearLegacy_updated_atChange(): void;
  isSavedChangeToLegacy_updated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get name(): string;
  set name(value: string | number | boolean);
  namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChange(): [string, string] | null;
  nameWillChange(): unknown;
  nameWas(): string;
  namePreviousChange(): [string, string] | null;
  namePreviouslyWas(): string;
  restoreName(): void;
  clearNameChange(): void;
  isSavedChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToName(): [string, string] | null;
  nameBeforeLastSave(): string;
  isWillSaveChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChangeToBeSaved(): [string, string] | null;
  nameInDatabase(): string;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  get created_at(): TimeWithZone | RubyTime;
  set created_at(value: TimeWithZone | RubyTime | string);
  created_atPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_atWillChange(): unknown;
  created_atWas(): TimeWithZone | RubyTime;
  created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreCreated_at(): void;
  clearCreated_atChange(): void;
  isSavedChangeToCreated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToCreated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToCreated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_atInDatabase(): TimeWithZone | RubyTime;
  get updated_at(): TimeWithZone | RubyTime;
  set updated_at(value: TimeWithZone | RubyTime | string);
  updated_atPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_atWillChange(): unknown;
  updated_atWas(): TimeWithZone | RubyTime;
  updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreUpdated_at(): void;
  clearUpdated_atChange(): void;
  isSavedChangeToUpdated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToUpdated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToUpdated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_atInDatabase(): TimeWithZone | RubyTime;
  get created_on(): TimeWithZone | RubyTime;
  set created_on(value: TimeWithZone | RubyTime | string);
  created_onPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_onWillChange(): unknown;
  created_onWas(): TimeWithZone | RubyTime;
  created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreCreated_on(): void;
  clearCreated_onChange(): void;
  isSavedChangeToCreated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToCreated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToCreated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_onInDatabase(): TimeWithZone | RubyTime;
  get updated_on(): TimeWithZone | RubyTime;
  set updated_on(value: TimeWithZone | RubyTime | string);
  updated_onPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_onWillChange(): unknown;
  updated_onWas(): TimeWithZone | RubyTime;
  updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreUpdated_on(): void;
  clearUpdated_onChange(): void;
  isSavedChangeToUpdated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToUpdated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToUpdated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_onInDatabase(): TimeWithZone | RubyTime;
  constructor: typeof DeveloperOrderedBySalary;
}

constSet(TopLevel, "DeveloperOrderedBySalary", DeveloperOrderedBySalary);
DescendantsTracker.registerSubclass(Base, DeveloperOrderedBySalary);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class DeveloperCalledDavid extends Base {
  static {
    this.tableName = "developers";
    this.defaultScope(function () {
      return this.where("name = 'David'");
    });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface DeveloperCalledDavid {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_at(): TimeWithZone | RubyTime;
  set legacy_updated_at(value: TimeWithZone | RubyTime | string);
  legacy_updated_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atWillChange(): unknown;
  legacy_updated_atWas(): TimeWithZone | RubyTime;
  legacy_updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_at(): void;
  clearLegacy_updated_atChange(): void;
  isSavedChangeToLegacy_updated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get name(): string;
  set name(value: string | number | boolean);
  namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChange(): [string, string] | null;
  nameWillChange(): unknown;
  nameWas(): string;
  namePreviousChange(): [string, string] | null;
  namePreviouslyWas(): string;
  restoreName(): void;
  clearNameChange(): void;
  isSavedChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToName(): [string, string] | null;
  nameBeforeLastSave(): string;
  isWillSaveChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChangeToBeSaved(): [string, string] | null;
  nameInDatabase(): string;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  constructor: typeof DeveloperCalledDavid;
}

constSet(TopLevel, "DeveloperCalledDavid", DeveloperCalledDavid);
DescendantsTracker.registerSubclass(Base, DeveloperCalledDavid);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class LazyLambdaDeveloperCalledDavid extends Base {
  static {
    this.tableName = "developers";
    this.defaultScope(function () {
      return this.where({ name: "David" });
    });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface LazyLambdaDeveloperCalledDavid {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_at(): TimeWithZone | RubyTime;
  set legacy_updated_at(value: TimeWithZone | RubyTime | string);
  legacy_updated_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atWillChange(): unknown;
  legacy_updated_atWas(): TimeWithZone | RubyTime;
  legacy_updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_at(): void;
  clearLegacy_updated_atChange(): void;
  isSavedChangeToLegacy_updated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get name(): string;
  set name(value: string | number | boolean);
  namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChange(): [string, string] | null;
  nameWillChange(): unknown;
  nameWas(): string;
  namePreviousChange(): [string, string] | null;
  namePreviouslyWas(): string;
  restoreName(): void;
  clearNameChange(): void;
  isSavedChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToName(): [string, string] | null;
  nameBeforeLastSave(): string;
  isWillSaveChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChangeToBeSaved(): [string, string] | null;
  nameInDatabase(): string;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  constructor: typeof LazyLambdaDeveloperCalledDavid;
}

constSet(TopLevel, "LazyLambdaDeveloperCalledDavid", LazyLambdaDeveloperCalledDavid);
DescendantsTracker.registerSubclass(Base, LazyLambdaDeveloperCalledDavid);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class LazyBlockDeveloperCalledDavid extends Base {
  static {
    this.tableName = "developers";
    this.defaultScope(function () {
      return this.where({ name: "David" });
    });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface LazyBlockDeveloperCalledDavid {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_at(): TimeWithZone | RubyTime;
  set legacy_updated_at(value: TimeWithZone | RubyTime | string);
  legacy_updated_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atWillChange(): unknown;
  legacy_updated_atWas(): TimeWithZone | RubyTime;
  legacy_updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_at(): void;
  clearLegacy_updated_atChange(): void;
  isSavedChangeToLegacy_updated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get name(): string;
  set name(value: string | number | boolean);
  namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChange(): [string, string] | null;
  nameWillChange(): unknown;
  nameWas(): string;
  namePreviousChange(): [string, string] | null;
  namePreviouslyWas(): string;
  restoreName(): void;
  clearNameChange(): void;
  isSavedChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToName(): [string, string] | null;
  nameBeforeLastSave(): string;
  isWillSaveChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChangeToBeSaved(): [string, string] | null;
  nameInDatabase(): string;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  constructor: typeof LazyBlockDeveloperCalledDavid;
}

constSet(TopLevel, "LazyBlockDeveloperCalledDavid", LazyBlockDeveloperCalledDavid);
DescendantsTracker.registerSubclass(Base, LazyBlockDeveloperCalledDavid);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class CallableDeveloperCalledDavid extends Base {
  static {
    this.tableName = "developers";
    const call = this.where({ name: "David" });
    this.defaultScope({ call: () => call });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface CallableDeveloperCalledDavid {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_at(): TimeWithZone | RubyTime;
  set legacy_updated_at(value: TimeWithZone | RubyTime | string);
  legacy_updated_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atWillChange(): unknown;
  legacy_updated_atWas(): TimeWithZone | RubyTime;
  legacy_updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_at(): void;
  clearLegacy_updated_atChange(): void;
  isSavedChangeToLegacy_updated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get name(): string;
  set name(value: string | number | boolean);
  namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChange(): [string, string] | null;
  nameWillChange(): unknown;
  nameWas(): string;
  namePreviousChange(): [string, string] | null;
  namePreviouslyWas(): string;
  restoreName(): void;
  clearNameChange(): void;
  isSavedChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToName(): [string, string] | null;
  nameBeforeLastSave(): string;
  isWillSaveChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChangeToBeSaved(): [string, string] | null;
  nameInDatabase(): string;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  constructor: typeof CallableDeveloperCalledDavid;
}

constSet(TopLevel, "CallableDeveloperCalledDavid", CallableDeveloperCalledDavid);
DescendantsTracker.registerSubclass(Base, CallableDeveloperCalledDavid);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class ClassMethodDeveloperCalledDavid extends Base {
  static {
    this.tableName = "developers";
  }

  static defaultScope(this: any): any {
    return this.where({ name: "David" });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface ClassMethodDeveloperCalledDavid {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_at(): TimeWithZone | RubyTime;
  set legacy_updated_at(value: TimeWithZone | RubyTime | string);
  legacy_updated_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atWillChange(): unknown;
  legacy_updated_atWas(): TimeWithZone | RubyTime;
  legacy_updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_at(): void;
  clearLegacy_updated_atChange(): void;
  isSavedChangeToLegacy_updated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get name(): string;
  set name(value: string | number | boolean);
  namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChange(): [string, string] | null;
  nameWillChange(): unknown;
  nameWas(): string;
  namePreviousChange(): [string, string] | null;
  namePreviouslyWas(): string;
  restoreName(): void;
  clearNameChange(): void;
  isSavedChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToName(): [string, string] | null;
  nameBeforeLastSave(): string;
  isWillSaveChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChangeToBeSaved(): [string, string] | null;
  nameInDatabase(): string;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  constructor: typeof ClassMethodDeveloperCalledDavid;
}

constSet(TopLevel, "ClassMethodDeveloperCalledDavid", ClassMethodDeveloperCalledDavid);
DescendantsTracker.registerSubclass(Base, ClassMethodDeveloperCalledDavid);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class ClassMethodReferencingScopeDeveloperCalledDavid extends Base {
  declare static david: () => Relation<ClassMethodReferencingScopeDeveloperCalledDavid>;

  static {
    this.tableName = "developers";
    this.scope("david", function () {
      return this.where({ name: "David" });
    });
  }

  static defaultScope(this: any): any {
    return this.david();
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface ClassMethodReferencingScopeDeveloperCalledDavid {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_at(): TimeWithZone | RubyTime;
  set legacy_updated_at(value: TimeWithZone | RubyTime | string);
  legacy_updated_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atWillChange(): unknown;
  legacy_updated_atWas(): TimeWithZone | RubyTime;
  legacy_updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_at(): void;
  clearLegacy_updated_atChange(): void;
  isSavedChangeToLegacy_updated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get name(): string;
  set name(value: string | number | boolean);
  namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChange(): [string, string] | null;
  nameWillChange(): unknown;
  nameWas(): string;
  namePreviousChange(): [string, string] | null;
  namePreviouslyWas(): string;
  restoreName(): void;
  clearNameChange(): void;
  isSavedChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToName(): [string, string] | null;
  nameBeforeLastSave(): string;
  isWillSaveChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChangeToBeSaved(): [string, string] | null;
  nameInDatabase(): string;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  constructor: typeof ClassMethodReferencingScopeDeveloperCalledDavid;
}

constSet(
  TopLevel,
  "ClassMethodReferencingScopeDeveloperCalledDavid",
  ClassMethodReferencingScopeDeveloperCalledDavid,
);
DescendantsTracker.registerSubclass(Base, ClassMethodReferencingScopeDeveloperCalledDavid);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class LazyBlockReferencingScopeDeveloperCalledDavid extends Base {
  declare static david: () => Relation<LazyBlockReferencingScopeDeveloperCalledDavid>;

  static {
    this.tableName = "developers";
    this.scope("david", function () {
      return this.where({ name: "David" });
    });
    this.defaultScope(function () {
      return LazyBlockReferencingScopeDeveloperCalledDavid.david();
    });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface LazyBlockReferencingScopeDeveloperCalledDavid {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_at(): TimeWithZone | RubyTime;
  set legacy_updated_at(value: TimeWithZone | RubyTime | string);
  legacy_updated_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atWillChange(): unknown;
  legacy_updated_atWas(): TimeWithZone | RubyTime;
  legacy_updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_at(): void;
  clearLegacy_updated_atChange(): void;
  isSavedChangeToLegacy_updated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get name(): string;
  set name(value: string | number | boolean);
  namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChange(): [string, string] | null;
  nameWillChange(): unknown;
  nameWas(): string;
  namePreviousChange(): [string, string] | null;
  namePreviouslyWas(): string;
  restoreName(): void;
  clearNameChange(): void;
  isSavedChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToName(): [string, string] | null;
  nameBeforeLastSave(): string;
  isWillSaveChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChangeToBeSaved(): [string, string] | null;
  nameInDatabase(): string;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  constructor: typeof LazyBlockReferencingScopeDeveloperCalledDavid;
}

constSet(
  TopLevel,
  "LazyBlockReferencingScopeDeveloperCalledDavid",
  LazyBlockReferencingScopeDeveloperCalledDavid,
);
DescendantsTracker.registerSubclass(Base, LazyBlockReferencingScopeDeveloperCalledDavid);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class DeveloperCalledJamis extends Base {
  declare legacy_updated_at: TimeWithZone | RubyTime;
  declare static poor: () => Relation<DeveloperCalledJamis>;
  declare static david: () => Relation<DeveloperCalledJamis>;
  declare static david2: () => Relation<DeveloperCalledJamis>;

  static {
    this.tableName = "developers";
    this.aliasAttribute("created_at", "legacy_created_at");
    this.aliasAttribute("updated_at", "legacy_updated_at");
    this.aliasAttribute("created_on", "legacy_created_on");
    this.aliasAttribute("updated_on", "legacy_updated_on");
    this.defaultScope(function () {
      return this.where({ name: "Jamis" });
    });
    this.scope("poor", function () {
      return this.where("salary < 150000");
    });
    this.scope("david", function () {
      return this.where({ name: "David" });
    });
    this.scope("david2", function () {
      return this.unscoped().where({ name: "David" });
    });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface DeveloperCalledJamis {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get name(): string;
  set name(value: string | number | boolean);
  namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChange(): [string, string] | null;
  nameWillChange(): unknown;
  nameWas(): string;
  namePreviousChange(): [string, string] | null;
  namePreviouslyWas(): string;
  restoreName(): void;
  clearNameChange(): void;
  isSavedChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToName(): [string, string] | null;
  nameBeforeLastSave(): string;
  isWillSaveChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChangeToBeSaved(): [string, string] | null;
  nameInDatabase(): string;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  get created_at(): TimeWithZone | RubyTime;
  set created_at(value: TimeWithZone | RubyTime | string);
  created_atPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_atWillChange(): unknown;
  created_atWas(): TimeWithZone | RubyTime;
  created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreCreated_at(): void;
  clearCreated_atChange(): void;
  isSavedChangeToCreated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToCreated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToCreated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_atInDatabase(): TimeWithZone | RubyTime;
  get updated_at(): TimeWithZone | RubyTime;
  set updated_at(value: unknown);
  updated_atPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_atWillChange(): unknown;
  updated_atWas(): TimeWithZone | RubyTime;
  updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreUpdated_at(): void;
  clearUpdated_atChange(): void;
  isSavedChangeToUpdated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToUpdated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToUpdated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_atInDatabase(): TimeWithZone | RubyTime;
  get created_on(): TimeWithZone | RubyTime;
  set created_on(value: TimeWithZone | RubyTime | string);
  created_onPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_onWillChange(): unknown;
  created_onWas(): TimeWithZone | RubyTime;
  created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreCreated_on(): void;
  clearCreated_onChange(): void;
  isSavedChangeToCreated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToCreated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToCreated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_onInDatabase(): TimeWithZone | RubyTime;
  get updated_on(): TimeWithZone | RubyTime;
  set updated_on(value: TimeWithZone | RubyTime | string);
  updated_onPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_onWillChange(): unknown;
  updated_onWas(): TimeWithZone | RubyTime;
  updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreUpdated_on(): void;
  clearUpdated_onChange(): void;
  isSavedChangeToUpdated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToUpdated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToUpdated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_onInDatabase(): TimeWithZone | RubyTime;
  constructor: typeof DeveloperCalledJamis;
}

constSet(TopLevel, "DeveloperCalledJamis", DeveloperCalledJamis);
DescendantsTracker.registerSubclass(Base, DeveloperCalledJamis);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class PoorDeveloperCalledJamis extends Base {
  static {
    this.tableName = "developers";
    this.defaultScope(function () {
      return this.where({ name: "Jamis", salary: 50000 });
    });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface PoorDeveloperCalledJamis {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_at(): TimeWithZone | RubyTime;
  set legacy_updated_at(value: TimeWithZone | RubyTime | string);
  legacy_updated_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atWillChange(): unknown;
  legacy_updated_atWas(): TimeWithZone | RubyTime;
  legacy_updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_at(): void;
  clearLegacy_updated_atChange(): void;
  isSavedChangeToLegacy_updated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get name(): string;
  set name(value: string | number | boolean);
  namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChange(): [string, string] | null;
  nameWillChange(): unknown;
  nameWas(): string;
  namePreviousChange(): [string, string] | null;
  namePreviouslyWas(): string;
  restoreName(): void;
  clearNameChange(): void;
  isSavedChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToName(): [string, string] | null;
  nameBeforeLastSave(): string;
  isWillSaveChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChangeToBeSaved(): [string, string] | null;
  nameInDatabase(): string;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  constructor: typeof PoorDeveloperCalledJamis;
}

constSet(TopLevel, "PoorDeveloperCalledJamis", PoorDeveloperCalledJamis);
DescendantsTracker.registerSubclass(Base, PoorDeveloperCalledJamis);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class InheritedPoorDeveloperCalledJamis extends DeveloperCalledJamis {
  static {
    this.tableName = "developers";
    this.defaultScope(function () {
      return this.where({ salary: 50000 });
    });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface InheritedPoorDeveloperCalledJamis {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get name(): string;
  set name(value: string | number | boolean);
  namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChange(): [string, string] | null;
  nameWillChange(): unknown;
  nameWas(): string;
  namePreviousChange(): [string, string] | null;
  namePreviouslyWas(): string;
  restoreName(): void;
  clearNameChange(): void;
  isSavedChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToName(): [string, string] | null;
  nameBeforeLastSave(): string;
  isWillSaveChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChangeToBeSaved(): [string, string] | null;
  nameInDatabase(): string;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  constructor: typeof InheritedPoorDeveloperCalledJamis;
}

constSet(TopLevel, "InheritedPoorDeveloperCalledJamis", InheritedPoorDeveloperCalledJamis);
DescendantsTracker.registerSubclass(DeveloperCalledJamis, InheritedPoorDeveloperCalledJamis);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class MultiplePoorDeveloperCalledJamis extends Base {
  static {
    this.tableName = "developers";
    this.defaultScope(function () {
      return this;
    });
    this.defaultScope(function () {
      return this.where({ name: "Jamis" });
    });
    this.defaultScope(function () {
      return this.where({ salary: 50000 });
    });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface MultiplePoorDeveloperCalledJamis {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_at(): TimeWithZone | RubyTime;
  set legacy_updated_at(value: TimeWithZone | RubyTime | string);
  legacy_updated_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atWillChange(): unknown;
  legacy_updated_atWas(): TimeWithZone | RubyTime;
  legacy_updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_at(): void;
  clearLegacy_updated_atChange(): void;
  isSavedChangeToLegacy_updated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get name(): string;
  set name(value: string | number | boolean);
  namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChange(): [string, string] | null;
  nameWillChange(): unknown;
  nameWas(): string;
  namePreviousChange(): [string, string] | null;
  namePreviouslyWas(): string;
  restoreName(): void;
  clearNameChange(): void;
  isSavedChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToName(): [string, string] | null;
  nameBeforeLastSave(): string;
  isWillSaveChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChangeToBeSaved(): [string, string] | null;
  nameInDatabase(): string;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  constructor: typeof MultiplePoorDeveloperCalledJamis;
}

constSet(TopLevel, "MultiplePoorDeveloperCalledJamis", MultiplePoorDeveloperCalledJamis);
DescendantsTracker.registerSubclass(Base, MultiplePoorDeveloperCalledJamis);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class ModuleIncludedPoorDeveloperCalledJamis extends DeveloperCalledJamis {
  static {
    this.tableName = "developers";
    this.defaultScope(function () {
      return this.where({ salary: 50000 });
    });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface ModuleIncludedPoorDeveloperCalledJamis {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get name(): string;
  set name(value: string | number | boolean);
  namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChange(): [string, string] | null;
  nameWillChange(): unknown;
  nameWas(): string;
  namePreviousChange(): [string, string] | null;
  namePreviouslyWas(): string;
  restoreName(): void;
  clearNameChange(): void;
  isSavedChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToName(): [string, string] | null;
  nameBeforeLastSave(): string;
  isWillSaveChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChangeToBeSaved(): [string, string] | null;
  nameInDatabase(): string;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  constructor: typeof ModuleIncludedPoorDeveloperCalledJamis;
}

constSet(
  TopLevel,
  "ModuleIncludedPoorDeveloperCalledJamis",
  ModuleIncludedPoorDeveloperCalledJamis,
);
DescendantsTracker.registerSubclass(DeveloperCalledJamis, ModuleIncludedPoorDeveloperCalledJamis);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class EagerDeveloperWithDefaultScope extends Base {
  declare projects: AssociationProxy<Project>;

  static {
    this.tableName = "developers";
    this.hasAndBelongsToMany(
      "projects",
      function () {
        return this.order("projects.id");
      },
      {
        foreignKey: "developer_id",
        joinTable: "developers_projects",
      },
    );
    this.defaultScope(function () {
      return this.includes(":projects");
    });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface EagerDeveloperWithDefaultScope {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_at(): TimeWithZone | RubyTime;
  set legacy_updated_at(value: TimeWithZone | RubyTime | string);
  legacy_updated_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atWillChange(): unknown;
  legacy_updated_atWas(): TimeWithZone | RubyTime;
  legacy_updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_at(): void;
  clearLegacy_updated_atChange(): void;
  isSavedChangeToLegacy_updated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get name(): string;
  set name(value: string | number | boolean);
  namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChange(): [string, string] | null;
  nameWillChange(): unknown;
  nameWas(): string;
  namePreviousChange(): [string, string] | null;
  namePreviouslyWas(): string;
  restoreName(): void;
  clearNameChange(): void;
  isSavedChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToName(): [string, string] | null;
  nameBeforeLastSave(): string;
  isWillSaveChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChangeToBeSaved(): [string, string] | null;
  nameInDatabase(): string;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  constructor: typeof EagerDeveloperWithDefaultScope;
}

constSet(TopLevel, "EagerDeveloperWithDefaultScope", EagerDeveloperWithDefaultScope);
DescendantsTracker.registerSubclass(Base, EagerDeveloperWithDefaultScope);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class EagerDeveloperWithClassMethodDefaultScope extends Base {
  declare projects: AssociationProxy<Project>;

  static {
    this.tableName = "developers";
    this.hasAndBelongsToMany(
      "projects",
      function () {
        return this.order("projects.id");
      },
      {
        foreignKey: "developer_id",
        joinTable: "developers_projects",
      },
    );
  }

  static defaultScope(this: any): any {
    return this.includes(":projects");
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface EagerDeveloperWithClassMethodDefaultScope {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_at(): TimeWithZone | RubyTime;
  set legacy_updated_at(value: TimeWithZone | RubyTime | string);
  legacy_updated_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atWillChange(): unknown;
  legacy_updated_atWas(): TimeWithZone | RubyTime;
  legacy_updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_at(): void;
  clearLegacy_updated_atChange(): void;
  isSavedChangeToLegacy_updated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get name(): string;
  set name(value: string | number | boolean);
  namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChange(): [string, string] | null;
  nameWillChange(): unknown;
  nameWas(): string;
  namePreviousChange(): [string, string] | null;
  namePreviouslyWas(): string;
  restoreName(): void;
  clearNameChange(): void;
  isSavedChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToName(): [string, string] | null;
  nameBeforeLastSave(): string;
  isWillSaveChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChangeToBeSaved(): [string, string] | null;
  nameInDatabase(): string;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  constructor: typeof EagerDeveloperWithClassMethodDefaultScope;
}

constSet(
  TopLevel,
  "EagerDeveloperWithClassMethodDefaultScope",
  EagerDeveloperWithClassMethodDefaultScope,
);
DescendantsTracker.registerSubclass(Base, EagerDeveloperWithClassMethodDefaultScope);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class EagerDeveloperWithLambdaDefaultScope extends Base {
  declare projects: AssociationProxy<Project>;

  static {
    this.tableName = "developers";
    this.hasAndBelongsToMany(
      "projects",
      function () {
        return this.order("projects.id");
      },
      {
        foreignKey: "developer_id",
        joinTable: "developers_projects",
      },
    );
    this.defaultScope(function () {
      return this.includes(":projects");
    });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface EagerDeveloperWithLambdaDefaultScope {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_at(): TimeWithZone | RubyTime;
  set legacy_updated_at(value: TimeWithZone | RubyTime | string);
  legacy_updated_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atWillChange(): unknown;
  legacy_updated_atWas(): TimeWithZone | RubyTime;
  legacy_updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_at(): void;
  clearLegacy_updated_atChange(): void;
  isSavedChangeToLegacy_updated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get name(): string;
  set name(value: string | number | boolean);
  namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChange(): [string, string] | null;
  nameWillChange(): unknown;
  nameWas(): string;
  namePreviousChange(): [string, string] | null;
  namePreviouslyWas(): string;
  restoreName(): void;
  clearNameChange(): void;
  isSavedChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToName(): [string, string] | null;
  nameBeforeLastSave(): string;
  isWillSaveChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChangeToBeSaved(): [string, string] | null;
  nameInDatabase(): string;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  constructor: typeof EagerDeveloperWithLambdaDefaultScope;
}

constSet(TopLevel, "EagerDeveloperWithLambdaDefaultScope", EagerDeveloperWithLambdaDefaultScope);
DescendantsTracker.registerSubclass(Base, EagerDeveloperWithLambdaDefaultScope);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class EagerDeveloperWithBlockDefaultScope extends Base {
  declare projects: AssociationProxy<Project>;

  static {
    this.tableName = "developers";
    this.hasAndBelongsToMany(
      "projects",
      function () {
        return this.order("projects.id");
      },
      {
        foreignKey: "developer_id",
        joinTable: "developers_projects",
      },
    );
    this.defaultScope(function () {
      return this.includes(":projects");
    });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface EagerDeveloperWithBlockDefaultScope {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_at(): TimeWithZone | RubyTime;
  set legacy_updated_at(value: TimeWithZone | RubyTime | string);
  legacy_updated_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atWillChange(): unknown;
  legacy_updated_atWas(): TimeWithZone | RubyTime;
  legacy_updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_at(): void;
  clearLegacy_updated_atChange(): void;
  isSavedChangeToLegacy_updated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get name(): string;
  set name(value: string | number | boolean);
  namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChange(): [string, string] | null;
  nameWillChange(): unknown;
  nameWas(): string;
  namePreviousChange(): [string, string] | null;
  namePreviouslyWas(): string;
  restoreName(): void;
  clearNameChange(): void;
  isSavedChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToName(): [string, string] | null;
  nameBeforeLastSave(): string;
  isWillSaveChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChangeToBeSaved(): [string, string] | null;
  nameInDatabase(): string;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  constructor: typeof EagerDeveloperWithBlockDefaultScope;
}

constSet(TopLevel, "EagerDeveloperWithBlockDefaultScope", EagerDeveloperWithBlockDefaultScope);
DescendantsTracker.registerSubclass(Base, EagerDeveloperWithBlockDefaultScope);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class EagerDeveloperWithCallableDefaultScope extends Base {
  declare projects: AssociationProxy<Project>;

  static {
    this.tableName = "developers";
    this.hasAndBelongsToMany(
      "projects",
      function () {
        return this.order("projects.id");
      },
      {
        foreignKey: "developer_id",
        joinTable: "developers_projects",
      },
    );
    const call = this.includes(":projects");
    this.defaultScope({ call: () => call });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface EagerDeveloperWithCallableDefaultScope {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_at(): TimeWithZone | RubyTime;
  set legacy_updated_at(value: TimeWithZone | RubyTime | string);
  legacy_updated_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atWillChange(): unknown;
  legacy_updated_atWas(): TimeWithZone | RubyTime;
  legacy_updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_at(): void;
  clearLegacy_updated_atChange(): void;
  isSavedChangeToLegacy_updated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get name(): string;
  set name(value: string | number | boolean);
  namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChange(): [string, string] | null;
  nameWillChange(): unknown;
  nameWas(): string;
  namePreviousChange(): [string, string] | null;
  namePreviouslyWas(): string;
  restoreName(): void;
  clearNameChange(): void;
  isSavedChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToName(): [string, string] | null;
  nameBeforeLastSave(): string;
  isWillSaveChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChangeToBeSaved(): [string, string] | null;
  nameInDatabase(): string;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  constructor: typeof EagerDeveloperWithCallableDefaultScope;
}

constSet(
  TopLevel,
  "EagerDeveloperWithCallableDefaultScope",
  EagerDeveloperWithCallableDefaultScope,
);
DescendantsTracker.registerSubclass(Base, EagerDeveloperWithCallableDefaultScope);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class ThreadsafeDeveloper extends Base {
  static {
    this.tableName = "developers";
    this.defaultScope(function () {
      return this.limit(1);
    });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface ThreadsafeDeveloper {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_at(): TimeWithZone | RubyTime;
  set legacy_updated_at(value: TimeWithZone | RubyTime | string);
  legacy_updated_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atWillChange(): unknown;
  legacy_updated_atWas(): TimeWithZone | RubyTime;
  legacy_updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_at(): void;
  clearLegacy_updated_atChange(): void;
  isSavedChangeToLegacy_updated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get name(): string;
  set name(value: string | number | boolean);
  namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChange(): [string, string] | null;
  nameWillChange(): unknown;
  nameWas(): string;
  namePreviousChange(): [string, string] | null;
  namePreviouslyWas(): string;
  restoreName(): void;
  clearNameChange(): void;
  isSavedChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToName(): [string, string] | null;
  nameBeforeLastSave(): string;
  isWillSaveChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChangeToBeSaved(): [string, string] | null;
  nameInDatabase(): string;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  constructor: typeof ThreadsafeDeveloper;
}

constSet(TopLevel, "ThreadsafeDeveloper", ThreadsafeDeveloper);
DescendantsTracker.registerSubclass(Base, ThreadsafeDeveloper);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class CachedDeveloper extends Base {
  static {
    this.tableName = "developers";
    this.cacheTimestampFormat = "number";
    this.aliasAttribute("created_at", "legacy_created_at");
    this.aliasAttribute("updated_at", "legacy_updated_at");
    this.aliasAttribute("created_on", "legacy_created_on");
    this.aliasAttribute("updated_on", "legacy_updated_on");
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface CachedDeveloper {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_at(): TimeWithZone | RubyTime;
  set legacy_updated_at(value: TimeWithZone | RubyTime | string);
  legacy_updated_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atWillChange(): unknown;
  legacy_updated_atWas(): TimeWithZone | RubyTime;
  legacy_updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_at(): void;
  clearLegacy_updated_atChange(): void;
  isSavedChangeToLegacy_updated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get name(): string;
  set name(value: string | number | boolean);
  namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChange(): [string, string] | null;
  nameWillChange(): unknown;
  nameWas(): string;
  namePreviousChange(): [string, string] | null;
  namePreviouslyWas(): string;
  restoreName(): void;
  clearNameChange(): void;
  isSavedChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToName(): [string, string] | null;
  nameBeforeLastSave(): string;
  isWillSaveChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChangeToBeSaved(): [string, string] | null;
  nameInDatabase(): string;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  get created_at(): TimeWithZone | RubyTime;
  set created_at(value: TimeWithZone | RubyTime | string);
  created_atPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_atWillChange(): unknown;
  created_atWas(): TimeWithZone | RubyTime;
  created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreCreated_at(): void;
  clearCreated_atChange(): void;
  isSavedChangeToCreated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToCreated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToCreated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_atInDatabase(): TimeWithZone | RubyTime;
  get updated_at(): TimeWithZone | RubyTime;
  set updated_at(value: TimeWithZone | RubyTime | string);
  updated_atPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_atWillChange(): unknown;
  updated_atWas(): TimeWithZone | RubyTime;
  updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreUpdated_at(): void;
  clearUpdated_atChange(): void;
  isSavedChangeToUpdated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToUpdated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToUpdated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_atInDatabase(): TimeWithZone | RubyTime;
  get created_on(): TimeWithZone | RubyTime;
  set created_on(value: TimeWithZone | RubyTime | string);
  created_onPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_onWillChange(): unknown;
  created_onWas(): TimeWithZone | RubyTime;
  created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreCreated_on(): void;
  clearCreated_onChange(): void;
  isSavedChangeToCreated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToCreated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToCreated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_onInDatabase(): TimeWithZone | RubyTime;
  get updated_on(): TimeWithZone | RubyTime;
  set updated_on(value: TimeWithZone | RubyTime | string);
  updated_onPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_onWillChange(): unknown;
  updated_onWas(): TimeWithZone | RubyTime;
  updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreUpdated_on(): void;
  clearUpdated_onChange(): void;
  isSavedChangeToUpdated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToUpdated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToUpdated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_onInDatabase(): TimeWithZone | RubyTime;
  constructor: typeof CachedDeveloper;
}

constSet(TopLevel, "CachedDeveloper", CachedDeveloper);
DescendantsTracker.registerSubclass(Base, CachedDeveloper);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class DeveloperWithIncorrectlyOrderedHasManyThrough extends Base {
  declare companies: AssociationProxy<Company>;
  declare contracts: AssociationProxy<Contract>;

  static {
    this.tableName = "developers";
    this.hasMany("companies", { through: "contracts" });
    this.hasMany("contracts", { foreignKey: "developer_id" });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface DeveloperWithIncorrectlyOrderedHasManyThrough {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_at(): TimeWithZone | RubyTime;
  set legacy_updated_at(value: TimeWithZone | RubyTime | string);
  legacy_updated_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atWillChange(): unknown;
  legacy_updated_atWas(): TimeWithZone | RubyTime;
  legacy_updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_at(): void;
  clearLegacy_updated_atChange(): void;
  isSavedChangeToLegacy_updated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get name(): string;
  set name(value: string | number | boolean);
  namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChange(): [string, string] | null;
  nameWillChange(): unknown;
  nameWas(): string;
  namePreviousChange(): [string, string] | null;
  namePreviouslyWas(): string;
  restoreName(): void;
  clearNameChange(): void;
  isSavedChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToName(): [string, string] | null;
  nameBeforeLastSave(): string;
  isWillSaveChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChangeToBeSaved(): [string, string] | null;
  nameInDatabase(): string;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  constructor: typeof DeveloperWithIncorrectlyOrderedHasManyThrough;
}

constSet(
  TopLevel,
  "DeveloperWithIncorrectlyOrderedHasManyThrough",
  DeveloperWithIncorrectlyOrderedHasManyThrough,
);
DescendantsTracker.registerSubclass(Base, DeveloperWithIncorrectlyOrderedHasManyThrough);

export class DeveloperName extends StringType {
  deserialize(value: unknown): string {
    return `Developer: ${value}`;
  }
}
constSet(TopLevel, "DeveloperName", DeveloperName);

Type.register("developer_name", DeveloperName);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class AttributedDeveloper extends Base {
  declare name: unknown;

  static {
    this.tableName = "developers";
    this.attribute("name", "developer_name");
    this.ignoredColumns = ["name"];
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface AttributedDeveloper {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_at(): TimeWithZone | RubyTime;
  set legacy_updated_at(value: TimeWithZone | RubyTime | string);
  legacy_updated_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atWillChange(): unknown;
  legacy_updated_atWas(): TimeWithZone | RubyTime;
  legacy_updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_at(): void;
  clearLegacy_updated_atChange(): void;
  isSavedChangeToLegacy_updated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  constructor: typeof AttributedDeveloper;
}

constSet(TopLevel, "AttributedDeveloper", AttributedDeveloper);
DescendantsTracker.registerSubclass(Base, AttributedDeveloper);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class ColumnNamesCachedDeveloper extends Base {
  static {
    this.tableName = "developers";
    if (this.columnNames().includes("name")) this.ignoredColumns = [...this.ignoredColumns, "name"];
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface ColumnNamesCachedDeveloper {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_at(): TimeWithZone | RubyTime;
  set legacy_updated_at(value: TimeWithZone | RubyTime | string);
  legacy_updated_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atWillChange(): unknown;
  legacy_updated_atWas(): TimeWithZone | RubyTime;
  legacy_updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_at(): void;
  clearLegacy_updated_atChange(): void;
  isSavedChangeToLegacy_updated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get name(): string;
  set name(value: string | number | boolean);
  namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChange(): [string, string] | null;
  nameWillChange(): unknown;
  nameWas(): string;
  namePreviousChange(): [string, string] | null;
  namePreviouslyWas(): string;
  restoreName(): void;
  clearNameChange(): void;
  isSavedChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToName(): [string, string] | null;
  nameBeforeLastSave(): string;
  isWillSaveChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChangeToBeSaved(): [string, string] | null;
  nameInDatabase(): string;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  constructor: typeof ColumnNamesCachedDeveloper;
}

constSet(TopLevel, "ColumnNamesCachedDeveloper", ColumnNamesCachedDeveloper);
DescendantsTracker.registerSubclass(Base, ColumnNamesCachedDeveloper);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class AuditRequiredDeveloper extends Base {
  declare requiredAuditLogs: AssociationProxy<AuditLogRequired>;

  static {
    this.tableName = "developers";
    this.hasMany("requiredAuditLogs", { className: "AuditLogRequired" });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface AuditRequiredDeveloper {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_at(): TimeWithZone | RubyTime;
  set legacy_updated_at(value: TimeWithZone | RubyTime | string);
  legacy_updated_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atWillChange(): unknown;
  legacy_updated_atWas(): TimeWithZone | RubyTime;
  legacy_updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_at(): void;
  clearLegacy_updated_atChange(): void;
  isSavedChangeToLegacy_updated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get name(): string;
  set name(value: string | number | boolean);
  namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChange(): [string, string] | null;
  nameWillChange(): unknown;
  nameWas(): string;
  namePreviousChange(): [string, string] | null;
  namePreviouslyWas(): string;
  restoreName(): void;
  clearNameChange(): void;
  isSavedChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToName(): [string, string] | null;
  nameBeforeLastSave(): string;
  isWillSaveChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChangeToBeSaved(): [string, string] | null;
  nameInDatabase(): string;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  constructor: typeof AuditRequiredDeveloper;
}

constSet(TopLevel, "AuditRequiredDeveloper", AuditRequiredDeveloper);
DescendantsTracker.registerSubclass(Base, AuditRequiredDeveloper);

export class OnlyColumnsDeveloper extends Base {
  declare requiredAuditLogs: AssociationProxy<AuditLogRequired>;

  static {
    this.tableName = "developers";
    this.onlyColumns = ["name", "salary", "firm_id", "mentor_id"];
    this.hasMany("requiredAuditLogs", { className: "AuditLogRequired" });
  }
}

constSet(TopLevel, "OnlyColumnsDeveloper", OnlyColumnsDeveloper);
DescendantsTracker.registerSubclass(Base, OnlyColumnsDeveloper);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class DevWithAfterTouch extends Base {
  declare afterTouchCalled: boolean | undefined;

  static {
    this.tableName = "developers";
    this.aliasAttribute("created_at", "legacy_created_at");
    this.aliasAttribute("updated_at", "legacy_updated_at");
    this.aliasAttribute("created_on", "legacy_created_on");
    this.aliasAttribute("updated_on", "legacy_updated_on");
    this.afterTouch(function (this: DevWithAfterTouch) {
      this.afterTouchCalled = true;
    });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface DevWithAfterTouch {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_at(): TimeWithZone | RubyTime;
  set legacy_updated_at(value: TimeWithZone | RubyTime | string);
  legacy_updated_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atWillChange(): unknown;
  legacy_updated_atWas(): TimeWithZone | RubyTime;
  legacy_updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_at(): void;
  clearLegacy_updated_atChange(): void;
  isSavedChangeToLegacy_updated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get name(): string;
  set name(value: string | number | boolean);
  namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChange(): [string, string] | null;
  nameWillChange(): unknown;
  nameWas(): string;
  namePreviousChange(): [string, string] | null;
  namePreviouslyWas(): string;
  restoreName(): void;
  clearNameChange(): void;
  isSavedChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToName(): [string, string] | null;
  nameBeforeLastSave(): string;
  isWillSaveChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChangeToBeSaved(): [string, string] | null;
  nameInDatabase(): string;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  get created_at(): TimeWithZone | RubyTime;
  set created_at(value: TimeWithZone | RubyTime | string);
  created_atPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_atWillChange(): unknown;
  created_atWas(): TimeWithZone | RubyTime;
  created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreCreated_at(): void;
  clearCreated_atChange(): void;
  isSavedChangeToCreated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToCreated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToCreated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_atInDatabase(): TimeWithZone | RubyTime;
  get updated_at(): TimeWithZone | RubyTime;
  set updated_at(value: TimeWithZone | RubyTime | string);
  updated_atPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_atWillChange(): unknown;
  updated_atWas(): TimeWithZone | RubyTime;
  updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreUpdated_at(): void;
  clearUpdated_atChange(): void;
  isSavedChangeToUpdated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToUpdated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToUpdated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_atInDatabase(): TimeWithZone | RubyTime;
  get created_on(): TimeWithZone | RubyTime;
  set created_on(value: TimeWithZone | RubyTime | string);
  created_onPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_onWillChange(): unknown;
  created_onWas(): TimeWithZone | RubyTime;
  created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreCreated_on(): void;
  clearCreated_onChange(): void;
  isSavedChangeToCreated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToCreated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToCreated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_onInDatabase(): TimeWithZone | RubyTime;
  get updated_on(): TimeWithZone | RubyTime;
  set updated_on(value: TimeWithZone | RubyTime | string);
  updated_onPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_onWillChange(): unknown;
  updated_onWas(): TimeWithZone | RubyTime;
  updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreUpdated_on(): void;
  clearUpdated_onChange(): void;
  isSavedChangeToUpdated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToUpdated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToUpdated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_onInDatabase(): TimeWithZone | RubyTime;
  constructor: typeof DevWithAfterTouch;
}

constSet(TopLevel, "DevWithAfterTouch", DevWithAfterTouch);
DescendantsTracker.registerSubclass(Base, DevWithAfterTouch);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class MutatingSaveKlass extends Base {
  declare legacy_updated_at: TimeWithZone | RubyTime;
  declare name: string;

  static {
    this.tableName = "developers";
    this.aliasAttribute("created_at", "legacy_created_at");
    this.aliasAttribute("updated_at", "legacy_updated_at");
    this.aliasAttribute("created_on", "legacy_created_on");
    this.aliasAttribute("updated_on", "legacy_updated_on");
    this.beforeSave(function (this: MutatingSaveKlass) {
      if (!this.isNewRecord()) {
        this.name = "Jack Bauer";
      }
    });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface MutatingSaveKlass {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  get created_at(): TimeWithZone | RubyTime;
  set created_at(value: TimeWithZone | RubyTime | string);
  created_atPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_atWillChange(): unknown;
  created_atWas(): TimeWithZone | RubyTime;
  created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreCreated_at(): void;
  clearCreated_atChange(): void;
  isSavedChangeToCreated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToCreated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToCreated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_atInDatabase(): TimeWithZone | RubyTime;
  get updated_at(): TimeWithZone | RubyTime;
  set updated_at(value: unknown);
  updated_atPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_atWillChange(): unknown;
  updated_atWas(): TimeWithZone | RubyTime;
  updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreUpdated_at(): void;
  clearUpdated_atChange(): void;
  isSavedChangeToUpdated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToUpdated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToUpdated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_atInDatabase(): TimeWithZone | RubyTime;
  get created_on(): TimeWithZone | RubyTime;
  set created_on(value: TimeWithZone | RubyTime | string);
  created_onPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_onWillChange(): unknown;
  created_onWas(): TimeWithZone | RubyTime;
  created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreCreated_on(): void;
  clearCreated_onChange(): void;
  isSavedChangeToCreated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToCreated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToCreated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_onInDatabase(): TimeWithZone | RubyTime;
  get updated_on(): TimeWithZone | RubyTime;
  set updated_on(value: TimeWithZone | RubyTime | string);
  updated_onPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_onWillChange(): unknown;
  updated_onWas(): TimeWithZone | RubyTime;
  updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreUpdated_on(): void;
  clearUpdated_onChange(): void;
  isSavedChangeToUpdated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToUpdated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToUpdated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_onInDatabase(): TimeWithZone | RubyTime;
  constructor: typeof MutatingSaveKlass;
}

constSet(TopLevel, "MutatingSaveKlass", MutatingSaveKlass);
DescendantsTracker.registerSubclass(Base, MutatingSaveKlass);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class MutatingUpdateKlass extends Base {
  declare legacy_updated_at: TimeWithZone | RubyTime;
  declare name: string;

  static {
    this.tableName = "developers";
    this.aliasAttribute("created_at", "legacy_created_at");
    this.aliasAttribute("updated_at", "legacy_updated_at");
    this.aliasAttribute("created_on", "legacy_created_on");
    this.aliasAttribute("updated_on", "legacy_updated_on");
    this.beforeUpdate(function (this: MutatingUpdateKlass) {
      if (!this.isNewRecord()) {
        this.name = "Jack Bauer";
      }
    });
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface MutatingUpdateKlass {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  get created_at(): TimeWithZone | RubyTime;
  set created_at(value: TimeWithZone | RubyTime | string);
  created_atPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_atWillChange(): unknown;
  created_atWas(): TimeWithZone | RubyTime;
  created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreCreated_at(): void;
  clearCreated_atChange(): void;
  isSavedChangeToCreated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToCreated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToCreated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_atInDatabase(): TimeWithZone | RubyTime;
  get updated_at(): TimeWithZone | RubyTime;
  set updated_at(value: unknown);
  updated_atPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_atWillChange(): unknown;
  updated_atWas(): TimeWithZone | RubyTime;
  updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreUpdated_at(): void;
  clearUpdated_atChange(): void;
  isSavedChangeToUpdated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToUpdated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToUpdated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_atInDatabase(): TimeWithZone | RubyTime;
  get created_on(): TimeWithZone | RubyTime;
  set created_on(value: TimeWithZone | RubyTime | string);
  created_onPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_onWillChange(): unknown;
  created_onWas(): TimeWithZone | RubyTime;
  created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreCreated_on(): void;
  clearCreated_onChange(): void;
  isSavedChangeToCreated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToCreated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToCreated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_onInDatabase(): TimeWithZone | RubyTime;
  get updated_on(): TimeWithZone | RubyTime;
  set updated_on(value: TimeWithZone | RubyTime | string);
  updated_onPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_onWillChange(): unknown;
  updated_onWas(): TimeWithZone | RubyTime;
  updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreUpdated_on(): void;
  clearUpdated_onChange(): void;
  isSavedChangeToUpdated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToUpdated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToUpdated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_onInDatabase(): TimeWithZone | RubyTime;
  constructor: typeof MutatingUpdateKlass;
}

constSet(TopLevel, "MutatingUpdateKlass", MutatingUpdateKlass);
DescendantsTracker.registerSubclass(Base, MutatingUpdateKlass);

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class NonMutatingUpdateKlass extends Base {
  declare legacy_updated_at: TimeWithZone | RubyTime;
  static {
    this.tableName = "developers";
    this.aliasAttribute("created_at", "legacy_created_at");
    this.aliasAttribute("updated_at", "legacy_updated_at");
    this.aliasAttribute("created_on", "legacy_created_on");
    this.aliasAttribute("updated_on", "legacy_updated_on");
    this.beforeUpdate(function () {});
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface NonMutatingUpdateKlass {
  get firm_id(): PrimaryKeyValue;
  set firm_id(value: PrimaryKeyValue);
  firm_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idWillChange(): unknown;
  firm_idWas(): PrimaryKeyValue;
  firm_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idPreviouslyWas(): PrimaryKeyValue;
  restoreFirm_id(): void;
  clearFirm_idChange(): void;
  isSavedChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirm_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToFirm_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  firm_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  firm_idInDatabase(): PrimaryKeyValue;
  get first_name(): string;
  set first_name(value: string | number | boolean);
  first_namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChange(): [string, string] | null;
  first_nameWillChange(): unknown;
  first_nameWas(): string;
  first_namePreviousChange(): [string, string] | null;
  first_namePreviouslyWas(): string;
  restoreFirst_name(): void;
  clearFirst_nameChange(): void;
  isSavedChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToFirst_name(): [string, string] | null;
  first_nameBeforeLastSave(): string;
  isWillSaveChangeToFirst_name(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  first_nameChangeToBeSaved(): [string, string] | null;
  first_nameInDatabase(): string;
  get legacy_created_at(): TimeWithZone | RubyTime;
  set legacy_created_at(value: TimeWithZone | RubyTime | string);
  legacy_created_atPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atWillChange(): unknown;
  legacy_created_atWas(): TimeWithZone | RubyTime;
  legacy_created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_at(): void;
  clearLegacy_created_atChange(): void;
  isSavedChangeToLegacy_created_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_at(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_atInDatabase(): TimeWithZone | RubyTime;
  get legacy_created_on(): TimeWithZone | RubyTime;
  set legacy_created_on(value: TimeWithZone | RubyTime | string);
  legacy_created_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onWillChange(): unknown;
  legacy_created_onWas(): TimeWithZone | RubyTime;
  legacy_created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_created_on(): void;
  clearLegacy_created_onChange(): void;
  isSavedChangeToLegacy_created_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_created_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_created_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_created_onInDatabase(): TimeWithZone | RubyTime;
  get legacy_updated_on(): TimeWithZone | RubyTime;
  set legacy_updated_on(value: TimeWithZone | RubyTime | string);
  legacy_updated_onPreviouslyChanged(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  legacy_updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onWillChange(): unknown;
  legacy_updated_onWas(): TimeWithZone | RubyTime;
  legacy_updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreLegacy_updated_on(): void;
  clearLegacy_updated_onChange(): void;
  isSavedChangeToLegacy_updated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToLegacy_updated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToLegacy_updated_on(options?: {
    from?: unknown;
    to?: unknown;
  }): boolean | undefined;
  legacy_updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  legacy_updated_onInDatabase(): TimeWithZone | RubyTime;
  get mentor_id(): PrimaryKeyValue;
  set mentor_id(value: PrimaryKeyValue);
  mentor_idPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idWillChange(): unknown;
  mentor_idWas(): PrimaryKeyValue;
  mentor_idPreviousChange(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idPreviouslyWas(): PrimaryKeyValue;
  restoreMentor_id(): void;
  clearMentor_idChange(): void;
  isSavedChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToMentor_id(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idBeforeLastSave(): PrimaryKeyValue;
  isWillSaveChangeToMentor_id(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  mentor_idChangeToBeSaved(): [PrimaryKeyValue, PrimaryKeyValue] | null;
  mentor_idInDatabase(): PrimaryKeyValue;
  get name(): string;
  set name(value: string | number | boolean);
  namePreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChange(): [string, string] | null;
  nameWillChange(): unknown;
  nameWas(): string;
  namePreviousChange(): [string, string] | null;
  namePreviouslyWas(): string;
  restoreName(): void;
  clearNameChange(): void;
  isSavedChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToName(): [string, string] | null;
  nameBeforeLastSave(): string;
  isWillSaveChangeToName(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  nameChangeToBeSaved(): [string, string] | null;
  nameInDatabase(): string;
  get salary(): number | null;
  set salary(value: number | null | string | bigint);
  salaryPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChange(): [number | null, number | null] | null;
  salaryWillChange(): unknown;
  salaryWas(): number | null;
  salaryPreviousChange(): [number | null, number | null] | null;
  salaryPreviouslyWas(): number | null;
  restoreSalary(): void;
  clearSalaryChange(): void;
  isSavedChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToSalary(): [number | null, number | null] | null;
  salaryBeforeLastSave(): number | null;
  isWillSaveChangeToSalary(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  salaryChangeToBeSaved(): [number | null, number | null] | null;
  salaryInDatabase(): number | null;
  get created_at(): TimeWithZone | RubyTime;
  set created_at(value: TimeWithZone | RubyTime | string);
  created_atPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_atWillChange(): unknown;
  created_atWas(): TimeWithZone | RubyTime;
  created_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreCreated_at(): void;
  clearCreated_atChange(): void;
  isSavedChangeToCreated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToCreated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToCreated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_atInDatabase(): TimeWithZone | RubyTime;
  get updated_at(): TimeWithZone | RubyTime;
  set updated_at(value: unknown);
  updated_atPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_atChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_atChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_atWillChange(): unknown;
  updated_atWas(): TimeWithZone | RubyTime;
  updated_atPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_atPreviouslyWas(): TimeWithZone | RubyTime;
  restoreUpdated_at(): void;
  clearUpdated_atChange(): void;
  isSavedChangeToUpdated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToUpdated_at(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_atBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToUpdated_at(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_atChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_atInDatabase(): TimeWithZone | RubyTime;
  get created_on(): TimeWithZone | RubyTime;
  set created_on(value: TimeWithZone | RubyTime | string);
  created_onPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_onWillChange(): unknown;
  created_onWas(): TimeWithZone | RubyTime;
  created_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreCreated_on(): void;
  clearCreated_onChange(): void;
  isSavedChangeToCreated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToCreated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToCreated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  created_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  created_onInDatabase(): TimeWithZone | RubyTime;
  get updated_on(): TimeWithZone | RubyTime;
  set updated_on(value: TimeWithZone | RubyTime | string);
  updated_onPreviouslyChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_onChanged(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_onChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_onWillChange(): unknown;
  updated_onWas(): TimeWithZone | RubyTime;
  updated_onPreviousChange(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_onPreviouslyWas(): TimeWithZone | RubyTime;
  restoreUpdated_on(): void;
  clearUpdated_onChange(): void;
  isSavedChangeToUpdated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  savedChangeToUpdated_on(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_onBeforeLastSave(): TimeWithZone | RubyTime;
  isWillSaveChangeToUpdated_on(options?: { from?: unknown; to?: unknown }): boolean | undefined;
  updated_onChangeToBeSaved(): [TimeWithZone | RubyTime, TimeWithZone | RubyTime] | null;
  updated_onInDatabase(): TimeWithZone | RubyTime;
  constructor: typeof NonMutatingUpdateKlass;
}

constSet(TopLevel, "NonMutatingUpdateKlass", NonMutatingUpdateKlass);
DescendantsTracker.registerSubclass(Base, NonMutatingUpdateKlass);
