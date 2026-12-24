import {
  Concern,
  extend,
  HashWithIndifferentAccess,
  type Extended,
  type Logger,
} from "@blazetrails/activesupport";
import type { Base, Relation } from "@blazetrails/activerecord";
import type { Nodes } from "@blazetrails/arel";
import type { Time as RubyTime } from "@blazetrails/date";
import type { TimeWithZone } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { format } from "@blazetrails/ruby-compat/kernel-format";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { rbCNumeric } from "@blazetrails/ruby-compat/numeric-class";
import { isPlainHash, rbFSend, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Psych } from "@blazetrails/ruby-compat/psych";
import { ObjectChangesAttribute } from "./attribute-serializers/object-changes-attribute.js";
import { Error } from "./errors.js";
import { PaperTrail } from "./namespaces.js";
import { WhereAttributeChanges } from "./queries/versions/where-attribute-changes.js";
import { WhereObject } from "./queries/versions/where-object.js";
import { WhereObjectChanges } from "./queries/versions/where-object-changes.js";
import { WhereObjectChangesFrom } from "./queries/versions/where-object-changes-from.js";
import { WhereObjectChangesTo } from "./queries/versions/where-object-changes-to.js";
import { RecordHistory } from "./record-history.js";
import type { ReifyOptions } from "./reifier.js";

const E_YAML_PERMITTED_CLASSES =
  "PaperTrail encountered a Psych::DisallowedClass error during deserialization of YAML column, " +
  "indicating that yaml_column_permitted_classes has not been configured correctly. %s";

/** @noRailsEquivalent PERMANENT */
export interface VersionClass extends VersionModelClass, VersionClassMethods {}

/** @noRailsEquivalent PERMANENT */
export type VersionColumns = {
  item_type: string;
  item_id: unknown;
  item_subtype?: string | null;
  event: string;
  whodunnit?: string | null;
  object?: unknown;
  object_changes?: unknown;
  created_at: RubyTime | TimeWithZone | null;
  get item(): Promise<Base | null> | Base | null;
  set item(value: Base | null);
};

/** @noRailsEquivalent PERMANENT */
export type VersionRecord = VersionModel;

declare class VersionModel extends Base {}

interface VersionModel extends VersionColumns {
  readonly logger: Logger | null | undefined;
  objectDeserialized(): unknown;
  reify(options?: ReifyOptions): Promise<Base | null>;
  changeset(): Promise<HashWithIndifferentAccess | null>;
  paperTrailOriginator(): Promise<string | null>;
  terminator(): string | null;
  versionAuthor(): string | null;
  next(): Promise<VersionRecord | null>;
  previous(): Promise<VersionRecord | null>;
  index(): Promise<number | null>;
  /** @internal */
  enforceVersionLimitBang(): Promise<void>;
}

type VersionModelClass = typeof VersionModel;
type SortOrder = [Nodes.Node, ...Nodes.Node[]];
type VersionClassMethods = typeof ClassMethods;

interface VersionState {
  _changeset?: HashWithIndifferentAccess | null;
  _paperTrailOriginator?: string | null;
  _terminator?: string | null;
  _next?: VersionRecord | null;
  _previous?: VersionRecord | null;
  _index?: number | null;
  _siblingVersions?: Relation<VersionRecord>;
}

type Version = VersionRecord & VersionState & { constructor: VersionClass };

export const ClassMethods = {
  withItemKeys(this: VersionClass, itemType: string, itemId: unknown): Relation<VersionRecord> {
    return this.where({ item_type: itemType, item_id: itemId });
  },

  creates(this: VersionClass): Relation<VersionRecord> {
    return this.where({ event: "create" });
  },

  updates(this: VersionClass): Relation<VersionRecord> {
    return this.where({ event: "update" });
  },

  destroys(this: VersionClass): Relation<VersionRecord> {
    return this.where({ event: "destroy" });
  },

  notCreates(this: VersionClass): Relation<VersionRecord> {
    return this.where().not({ event: "create" });
  },

  between(this: VersionClass, startTime: unknown, endTime: unknown): Relation<VersionRecord> {
    return this.where(
      this.arelTable
        .get("created_at")
        .gt(startTime)
        .and(this.arelTable.get("created_at").lt(endTime)),
    ).order(this.timestampSortOrder());
  },

  timestampSortOrder(this: VersionClass, direction = "asc"): SortOrder {
    const array: SortOrder = [
      rbFSend(this.arelTable.get("created_at"), direction.toLowerCase()) as Nodes.Node,
    ];
    if (this.isPrimaryKeyIsInt()) {
      array.push(
        rbFSend(
          this.arelTable.get(this.primaryKey as string),
          direction.toLowerCase(),
        ) as Nodes.Node,
      );
    }
    return array;
  },

  whereAttributeChanges(this: VersionClass, attribute: string): Relation<VersionRecord> {
    if (typeof attribute !== "string") {
      throw new ArgumentError("expected to receive a String or Symbol");
    }

    return new WhereAttributeChanges(this, attribute).execute();
  },

  whereObject(this: VersionClass, args: Record<string, unknown> = {}): Relation<VersionRecord> {
    if (!isPlainHash(args) && !((args as unknown) instanceof Map))
      throw new ArgumentError("expected to receive a Hash");
    return new WhereObject(this, args).execute();
  },

  whereObjectChanges(
    this: VersionClass,
    args: Record<string, unknown> = {},
  ): Relation<VersionRecord> {
    if (!isPlainHash(args) && !((args as unknown) instanceof Map))
      throw new ArgumentError("expected to receive a Hash");
    return new WhereObjectChanges(this, args).execute();
  },

  whereObjectChangesFrom(
    this: VersionClass,
    args: Record<string, unknown> = {},
  ): Relation<VersionRecord> {
    if (!isPlainHash(args) && !((args as unknown) instanceof Map))
      throw new ArgumentError("expected to receive a Hash");
    return new WhereObjectChangesFrom(this, args).execute();
  },

  whereObjectChangesTo(
    this: VersionClass,
    args: Record<string, unknown> = {},
  ): Relation<VersionRecord> {
    if (!isPlainHash(args) && !((args as unknown) instanceof Map))
      throw new ArgumentError("expected to receive a Hash");
    return new WhereObjectChangesTo(this, args).execute();
  },

  isPrimaryKeyIsInt(this: VersionClass & { _primaryKeyIsInt?: boolean }): boolean {
    if (Object.hasOwn(this, "_primaryKeyIsInt") && this._primaryKeyIsInt) return true;
    try {
      return (this._primaryKeyIsInt =
        this.columnsHash()[this.primaryKey as string].type === "integer");
    } catch {
      return true;
    }
  },

  isObjectColIsJson(this: VersionClass): boolean {
    return ["json", "jsonb"].includes(this.columnsHash()["object"].type as string);
  },

  isObjectChangesColIsJson(this: VersionClass): boolean {
    return ["json", "jsonb"].includes(this.columnsHash()["object_changes"]?.type as string);
  },

  preceding(this: VersionClass, obj: unknown, timestampArg = false): Relation<VersionRecord> {
    if (timestampArg !== true && this.isPrimaryKeyIsInt()) {
      return precedingById.call(this, obj as VersionRecord);
    } else {
      return precedingByTimestamp.call(this, obj);
    }
  },

  subsequent(this: VersionClass, obj: unknown, timestampArg = false): Relation<VersionRecord> {
    if (timestampArg !== true && this.isPrimaryKeyIsInt()) {
      return subsequentById.call(this, obj as VersionRecord);
    } else {
      return subsequentByTimestamp.call(this, obj);
    }
  },
};

/** @internal */
function precedingById(this: VersionClass, obj: VersionRecord): Relation<VersionRecord> {
  return this.where(this.arelTable.get(this.primaryKey as string).lt(obj.id)).order(
    this.arelTable.get(this.primaryKey as string).desc(),
  );
}

/** @internal */
function precedingByTimestamp(this: VersionClass, obj: unknown): Relation<VersionRecord> {
  if (obj instanceof this) obj = obj.created_at;
  return this.where(this.arelTable.get("created_at").lt(obj)).order(
    this.timestampSortOrder("desc"),
  );
}

/** @internal */
function subsequentById(this: VersionClass, version: VersionRecord): Relation<VersionRecord> {
  return this.where(this.arelTable.get(this.primaryKey as string).gt(version.id)).order(
    this.arelTable.get(this.primaryKey as string).asc(),
  );
}

/** @internal */
function subsequentByTimestamp(this: VersionClass, obj: unknown): Relation<VersionRecord> {
  if (obj instanceof this) obj = obj.created_at;
  return this.where(this.arelTable.get("created_at").gt(obj)).order(this.timestampSortOrder());
}

const InstanceMethods = {
  objectDeserialized(this: VersionRecord): unknown {
    if ((this as Version).constructor.isObjectColIsJson()) {
      return this.object;
    } else {
      return PaperTrail.serializer.load(this.object as string);
    }
  },

  async reify(this: VersionRecord, options: ReifyOptions = {}): Promise<Base | null> {
    if (!(this as Version).constructor.columnNames().includes("object")) {
      throw new Error("reify requires an object column");
    }
    if (this.object == null) return null;
    return PaperTrail.Reifier.reify(this, options);
  },

  async changeset(this: VersionRecord): Promise<HashWithIndifferentAccess | null> {
    if (!(this as Version).constructor.columnNames().includes("object_changes")) return null;
    return ((this as Version)._changeset ??= await loadChangeset.call(this as Version));
  },

  async paperTrailOriginator(this: VersionRecord): Promise<string | null> {
    return ((this as Version)._paperTrailOriginator ??= (await this.previous())?.whodunnit ?? null);
  },

  terminator(this: VersionRecord): string | null {
    return ((this as Version)._terminator ??= this.whodunnit ?? null);
  },

  versionAuthor: undefined as unknown as (this: VersionRecord) => string | null,

  async next(this: VersionRecord): Promise<VersionRecord | null> {
    return ((this as Version)._next ??= await (
      siblingVersions.call(this as Version) as unknown as VersionClass
    )
      .subsequent(this)
      .first());
  },

  async previous(this: VersionRecord): Promise<VersionRecord | null> {
    return ((this as Version)._previous ??= await (
      siblingVersions.call(this as Version) as unknown as VersionClass
    )
      .preceding(this)
      .first());
  },

  /** @missingRailsName class — PERMANENT */
  async index(this: Version): Promise<number | null> {
    return (this._index ??= await new RecordHistory(
      siblingVersions.call(this),
      this.constructor,
    ).index(this));
  },

  /** @internal */
  async enforceVersionLimitBang(this: VersionRecord): Promise<void> {
    const limit = await versionLimit.call(this as Version);
    if (!rbObjIsKindOf(limit, rbCNumeric)) return;
    const previousVersions = (siblingVersions.call(this as Version) as unknown as VersionClass)
      .notCreates()
      .order((this as Version).constructor.timestampSortOrder("asc"));
    if (!((await previousVersions.size()) > Number(limit))) return;
    const lastVersions = await previousVersions.last(Number(limit));
    const excessVersions = (await previousVersions.toArray()).filter(
      (version) => !lastVersions.some((last) => last.equals(version)),
    );
    for (const version of excessVersions) await version.destroy();
  },
};

/**
 * @internal
 * @missingRailsName class — PERMANENT
 */
async function loadChangeset(this: Version): Promise<HashWithIndifferentAccess> {
  if (rbObjRespondTo(PaperTrail.config().objectChangesAdapter, "loadChangeset")) {
    return (
      PaperTrail.config().objectChangesAdapter as {
        loadChangeset(version: VersionRecord): HashWithIndifferentAccess;
      }
    ).loadChangeset(this);
  }

  const changes = new HashWithIndifferentAccess(objectChangesDeserialized.call(this));

  const item = await this.item;
  if (item != null) {
    new ObjectChangesAttribute(item.constructor).deserialize(changes);
  }

  return changes;
}

/** @internal */
export function objectChangesDeserialized(this: Version): unknown {
  if (this.constructor.isObjectChangesColIsJson()) {
    return this.object_changes;
  } else {
    try {
      return PaperTrail.serializer.load(this.object_changes as string);
    } catch (e) {
      if ((e as object).constructor === Psych.Exception) {
        warn(format(E_YAML_PERMITTED_CLASSES, e));
      }
      return {};
    }
  }
}

/** @internal */
function siblingVersions(this: Version): Relation<VersionRecord> {
  return (this._siblingVersions ??= this.constructor.withItemKeys(this.item_type, this.item_id));
}

/** @internal */
async function versionLimit(this: Version): Promise<unknown> {
  const klass = (await this.item)?.constructor ?? null;
  if (isLimitOption(klass)) {
    return klass!.paperTrailOptions!.limit;
  } else if (isBaseClassLimitOption(klass)) {
    return klass!.baseClass.paperTrailOptions!.limit;
  } else {
    return PaperTrail.config().versionLimit;
  }
}

/** @internal */
function isLimitOption(klass: typeof Base | null): boolean {
  return (
    rbObjRespondTo(klass, "paperTrailOptions") &&
    Object.hasOwn(klass!.paperTrailOptions as object, "limit")
  );
}

/** @internal */
function isBaseClassLimitOption(klass: typeof Base | null): boolean {
  return rbObjRespondTo(klass, "baseClass") && isLimitOption(klass!.baseClass);
}

export const VersionConcern = InstanceMethods as typeof InstanceMethods &
  Extended<typeof Concern> & { ClassMethods: typeof ClassMethods };
VersionConcern.versionAuthor = VersionConcern.terminator;
extend(VersionConcern, Concern);

VersionConcern.included(null, function (this: VersionClass) {
  this.belongsTo("item", { polymorphic: true, optional: true, inverseOf: false });
  this.validatesPresenceOf("event");
  this.afterCreate(":enforceVersionLimitBang");
});

VersionConcern.ClassMethods = ClassMethods;
