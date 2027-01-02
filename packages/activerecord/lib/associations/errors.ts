import { ActiveRecord } from "../namespaces.js";
import type { ThroughReflection } from "../reflection.js";
import { singularize, toSentence } from "@blazetrails/activesupport";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { formatter, SpellChecker } from "@blazetrails/did-you-mean";
import { ActiveRecordError, ConfigurationError } from "../errors.js";

export class AssociationNotFoundError extends ConfigurationError {
  readonly record: { readonly constructor: InverseOfAssociatedClass } | null;
  readonly associationName: string | null;
  private _corrections?: string[];

  constructor(
    record: { readonly constructor: InverseOfAssociatedClass } | null = null,
    associationName: string | null = null,
  ) {
    if (record && associationName) {
      super(
        `Association named '${associationName}' was not found on ${record.constructor.name}; perhaps you misspelled it?`,
      );
    } else {
      super("Association was not found.");
    }
    this.name = "ActiveRecord::AssociationNotFoundError";
    this.record = record;
    this.associationName = associationName;
  }

  get corrections(): string[] {
    if (this.record && this.associationName) {
      if (!this._corrections) {
        const maybeThese = Object.keys(this.record.constructor.reflections());
        this._corrections = new SpellChecker({ dictionary: maybeThese }).correct(
          this.associationName,
        );
      }
      return this._corrections;
    }
    return [];
  }

  detailedMessage(): string {
    return this.message + formatter().messageFor(this.corrections);
  }
}

/** @internal */
interface InverseOfReflection {
  readonly name: string;
  readonly options: Record<string, unknown>;
  readonly className: string;
  readonly klass: InverseOfAssociatedClass;
}

/** @internal */
interface InverseOfAssociatedClass {
  readonly name: string;
  reflections(): Readonly<Record<string, unknown>>;
}

/** @internal */
function inspectInverseOf(reflection: InverseOfReflection): string {
  const inverseOf = reflection.options["inverseOf"];
  return inverseOf == null ? "nil" : `:${String(inverseOf)}`;
}

export class InverseOfAssociationNotFoundError extends ActiveRecordError {
  readonly reflection: InverseOfReflection | null;
  readonly associatedClass: InverseOfAssociatedClass | null;
  private _corrections?: string[];

  constructor(
    reflection: InverseOfReflection | null = null,
    associatedClass: InverseOfAssociatedClass | null = null,
  ) {
    super(
      reflection
        ? `Could not find the inverse association for ${reflection.name} (${inspectInverseOf(
            reflection,
          )} in ${associatedClass == null ? reflection.className : associatedClass.name})`
        : "Could not find the inverse association.",
    );
    this.name = "ActiveRecord::InverseOfAssociationNotFoundError";
    this.reflection = reflection;
    if (reflection == null) {
      this.associatedClass = null;
    } else if (associatedClass != null) {
      this.associatedClass = associatedClass;
    } else {
      let klass: InverseOfAssociatedClass | null = null;
      try {
        klass = reflection.klass;
      } catch {
        klass = null;
      }
      this.associatedClass = klass;
    }
  }

  get corrections(): string[] {
    if (this.reflection && this.associatedClass) {
      if (!this._corrections) {
        const maybeThese = Object.keys(this.associatedClass.reflections());
        this._corrections = new SpellChecker({ dictionary: maybeThese }).correct(
          String(this.reflection.options["inverseOf"] ?? ""),
        );
      }
      return this._corrections;
    }
    return [];
  }

  detailedMessage(): string {
    return this.message + formatter().messageFor(this.corrections);
  }
}

export class InverseOfAssociationRecursiveError extends ActiveRecordError {
  readonly reflection: InverseOfReflection | null;

  constructor(reflection: InverseOfReflection | null = null) {
    super(
      reflection
        ? `Inverse association ${reflection.name} (${inspectInverseOf(reflection)} in ${
            reflection.className
          }) is recursive.`
        : "Inverse association is recursive.",
    );
    this.name = "ActiveRecord::InverseOfAssociationRecursiveError";
    this.reflection = reflection;
  }
}

/** @internal */
export interface HasManyThroughOwnerClass {
  readonly name: string;
  reflections(): Readonly<Record<string, unknown>>;
}

/** @internal */
export interface HasManyThroughReflection {
  readonly name: string;
  readonly options: Record<string, unknown>;
}

export class HasManyThroughAssociationNotFoundError extends ActiveRecordError {
  readonly ownerClass: HasManyThroughOwnerClass | null;
  readonly reflection: HasManyThroughReflection | null;
  private _corrections?: string[];

  constructor(
    ownerClass: HasManyThroughOwnerClass | null = null,
    reflection: HasManyThroughReflection | null = null,
  ) {
    if (ownerClass && reflection) {
      super(
        `Could not find the association :${String(reflection.options["through"])} in model ${ownerClass.name}`,
      );
      this.ownerClass = ownerClass;
      this.reflection = reflection;
    } else {
      super("Could not find the association.");
      this.ownerClass = null;
      this.reflection = null;
    }
    this.name = "ActiveRecord::HasManyThroughAssociationNotFoundError";
  }

  get corrections(): string[] {
    if (this.ownerClass && this.reflection) {
      if (!this._corrections) {
        const maybeThese = Object.keys(this.ownerClass.reflections()).filter(
          (n) => n !== this.reflection!.name,
        );
        this._corrections = new SpellChecker({ dictionary: maybeThese }).correct(
          String(this.reflection.options["through"] ?? ""),
        );
      }
      return this._corrections;
    }
    return [];
  }

  detailedMessage(): string {
    return this.message + formatter().messageFor(this.corrections);
  }
}

export class HasManyThroughAssociationPolymorphicSourceError extends ActiveRecordError {
  constructor(owner: string, association: string, source: string) {
    super(
      `Cannot have a has_many :through association '${association}' on ${owner} which goes through the polymorphic association '${source}'.`,
    );
    this.name = "ActiveRecord::HasManyThroughAssociationPolymorphicSourceError";
  }
}

export class HasManyThroughAssociationPolymorphicThroughError extends ActiveRecordError {
  constructor(owner: string, association: string) {
    super(
      `Cannot have a has_many :through association '${association}' on ${owner} that has a polymorphic :through association.`,
    );
    this.name = "ActiveRecord::HasManyThroughAssociationPolymorphicThroughError";
  }
}

export class HasManyThroughAssociationPointlessSourceTypeError extends ActiveRecordError {
  constructor(owner: string, association: string, source: string) {
    super(
      `Cannot have a has_many :through association '${association}' on ${owner} with a :source_type but the :source '${source}' is not polymorphic.`,
    );
    this.name = "ActiveRecord::HasManyThroughAssociationPointlessSourceTypeError";
  }
}

export class HasOneThroughCantAssociateThroughCollection extends ActiveRecordError {
  constructor(owner: string, association: string, through: string) {
    super(
      `Cannot have a has_one :through association '${association}' on ${owner} going through '${through}' which is a collection. Specify a has_one or belongs_to association instead.`,
    );
    this.name = "ActiveRecord::HasOneThroughCantAssociateThroughCollection";
  }
}

export class HasOneAssociationPolymorphicThroughError extends ActiveRecordError {
  constructor(owner: string, association: string) {
    super(
      `Cannot have a has_one :through association '${association}' on ${owner} that has a polymorphic :through association.`,
    );
    this.name = "ActiveRecord::HasOneAssociationPolymorphicThroughError";
  }
}

export class HasManyThroughSourceAssociationNotFoundError extends ActiveRecordError {
  constructor(reflection: ThroughReflection | null = null) {
    if (reflection) {
      const throughReflection = reflection.throughReflection!;
      const sourceReflectionNames = reflection.sourceReflectionNames();
      const sourceAssociations = Object.keys(reflection.throughReflection!.klass._reflections);
      super(
        `Could not find the source association(s) ${toSentence(
          sourceReflectionNames.map((name) => `:${name}`),
          { twoWordsConnector: " or ", lastWordConnector: ", or " },
        )} in model ${throughReflection.klass.name}. Try 'has_many :${reflection.name}, :through => :${throughReflection.name}, :source => <name>'. Is it one of ${toSentence(
          sourceAssociations,
          { twoWordsConnector: " or ", lastWordConnector: ", or " },
        )}?`,
      );
    } else {
      super("Could not find the source association(s).");
    }
    this.name = "ActiveRecord::HasManyThroughSourceAssociationNotFoundError";
  }
}

export class HasManyThroughOrderError extends ActiveRecordError {
  constructor(owner: string, association: string, through: string) {
    super(
      `Cannot have a has_many :through association '${association}' on ${owner} which goes through '${through}' before the through association is defined.`,
    );
    this.name = "ActiveRecord::HasManyThroughOrderError";
  }
}

export class ThroughCantAssociateThroughHasOneOrManyReflection extends ActiveRecordError {
  constructor(owner: string, association: string) {
    super(
      `Cannot modify association '${association}' on ${owner} because the source reflection is through a has_one or has_many reflection.`,
    );
    this.name = "ActiveRecord::ThroughCantAssociateThroughHasOneOrManyReflection";
  }
}

export class HasManyThroughCantAssociateThroughHasOneOrManyReflection extends ThroughCantAssociateThroughHasOneOrManyReflection {
  constructor(owner: string, association: string) {
    super(owner, association);
    this.name = "ActiveRecord::HasManyThroughCantAssociateThroughHasOneOrManyReflection";
  }
}

export class HasOneThroughCantAssociateThroughHasOneOrManyReflection extends ThroughCantAssociateThroughHasOneOrManyReflection {
  constructor(owner: string, association: string) {
    super(owner, association);
    this.name = "ActiveRecord::HasOneThroughCantAssociateThroughHasOneOrManyReflection";
  }
}

export interface CompositePrimaryKeyMismatchReflection {
  activeRecord?: unknown;
  name?: string;
  foreignKey?: () => string | string[];
  isHasOne?: () => boolean;
  isCollection?: () => boolean;
  activeRecordPrimaryKey?: string | string[];
  associationPrimaryKey?: () => string | string[];
}

function formatKey(key: string | string[]): string {
  return Array.isArray(key) ? `[${key.map((k) => `"${k}"`).join(", ")}]` : key;
}

/** @internal */
function reflectionPrimaryKey(
  reflection: CompositePrimaryKeyMismatchReflection,
): string | string[] | undefined {
  if (reflection.isHasOne?.() || reflection.isCollection?.()) {
    return reflection.activeRecordPrimaryKey;
  }
  return reflection.associationPrimaryKey?.();
}

export class CompositePrimaryKeyMismatchError extends ActiveRecordError {
  readonly reflection: CompositePrimaryKeyMismatchReflection | null = null;

  constructor(reflection?: CompositePrimaryKeyMismatchReflection | null) {
    let message: string;
    const primaryKey = reflection ? reflectionPrimaryKey(reflection) : undefined;
    if (
      reflection &&
      reflection.activeRecord != null &&
      reflection.name !== undefined &&
      primaryKey !== undefined &&
      reflection.foreignKey?.() !== undefined
    ) {
      const owner =
        typeof reflection.activeRecord === "string"
          ? reflection.activeRecord
          : (reflection.activeRecord as { name?: string }).name;
      const pk = formatKey(primaryKey);
      const fk = formatKey(reflection.foreignKey());
      message = `Association ${owner}#${reflection.name} primary key ${pk} doesn't match with foreign key ${fk}. Please specify query_constraints, or primary_key and foreign_key values.`;
    } else {
      message = "Association primary key doesn't match with foreign key.";
    }
    super(message);
    this.name = "ActiveRecord::CompositePrimaryKeyMismatchError";
  }
}

export class AmbiguousSourceReflectionForThroughAssociation extends ActiveRecordError {
  constructor(
    klass: string,
    macro: string,
    associationName: string,
    options: Record<string, unknown>,
    possibleSources: string[],
  ) {
    const exampleOptions = new Map(
      Object.entries(options).map(([key, value]) => [
        Symbol.for(key),
        typeof value === "string" && !["className", "sourceType"].includes(key)
          ? Symbol.for(value)
          : value,
      ]),
    );
    exampleOptions.set(Symbol.for("source"), Symbol.for(possibleSources[0]));

    super(
      "Ambiguous source reflection for through association. Please " +
        "specify a :source directive on your declaration like:\n" +
        "\n" +
        `  class ${klass} < ActiveRecord::Base\n` +
        `    ${macro} :${associationName}, ${rbInspect(exampleOptions)}\n` +
        "  end",
    );
    this.name = "ActiveRecord::AmbiguousSourceReflectionForThroughAssociation";
  }
}

export class ThroughNestedAssociationsAreReadonly extends ActiveRecordError {
  constructor(owner?: object | null, reflection?: { name: string } | null) {
    if (owner && reflection) {
      super(
        `Cannot modify association '${(owner.constructor as { name: string }).name}#${reflection.name}' because it goes through more than one other association.`,
      );
    } else {
      super("Through nested associations are read-only.");
    }
    this.name = "ActiveRecord::ThroughNestedAssociationsAreReadonly";
  }
}

export class HasManyThroughNestedAssociationsAreReadonly extends ThroughNestedAssociationsAreReadonly {
  constructor(owner?: object | null, reflection?: { name: string } | null) {
    super(owner, reflection);
    this.name = "ActiveRecord::HasManyThroughNestedAssociationsAreReadonly";
  }
}

export class HasOneThroughNestedAssociationsAreReadonly extends ThroughNestedAssociationsAreReadonly {
  constructor(owner?: object | null, reflection?: { name: string } | null) {
    super(owner, reflection);
    this.name = "ActiveRecord::HasOneThroughNestedAssociationsAreReadonly";
  }
}

export class EagerLoadPolymorphicError extends ActiveRecordError {
  constructor(reflection: { name: string } | null = null) {
    if (reflection != null) {
      super(`Cannot eagerly load the polymorphic association :${reflection.name}`);
    } else {
      super("Eager load polymorphic error.");
    }
    this.name = "ActiveRecord::EagerLoadPolymorphicError";
  }
}

export class DeleteRestrictionError extends ActiveRecordError {
  constructor(name?: string | null) {
    super(
      name != null
        ? `Cannot delete record because of dependent ${name}`
        : "Delete restriction error.",
    );
    this.name = "ActiveRecord::DeleteRestrictionError";
  }
}

export class DeprecatedAssociationError extends ActiveRecordError {
  constructor(message?: string) {
    super(message);
    this.name = "ActiveRecord::DeprecatedAssociationError";
  }
}

/** @noRailsEquivalent PERMANENT */
export class CollectionPersistedAssignmentError extends ActiveRecordError {
  constructor(association: string) {
    super(
      `Cannot assign collection association \`${association}\` by mass assignment when the ` +
        `replace needs the database: Trails replaces the collection at assignment time, ` +
        `which requires \`await\` in JS. Use \`await owner.${association}.replace([...])\` ` +
        `(or \`.concat(...)\` / \`.destroy(...)\`).`,
    );
    this.name = "CollectionPersistedAssignmentError";
  }
}

/** @noRailsEquivalent PERMANENT */
export class CollectionIdsAssignmentError extends ActiveRecordError {
  constructor(association: string) {
    const idsName = `${singularize(association)}Ids`;
    super(
      `Cannot assign collection association \`${association}\` ids by mass assignment: ` +
        `Rails resolves the ids with a query and replaces the collection at ` +
        `assignment time, which requires \`await\` in JS. Use ` +
        `\`await owner.update({ ${idsName}: [...] })\` (or ` +
        `\`await owner.association("${association}").idsWriter([...])\`).`,
    );
    this.name = "CollectionIdsAssignmentError";
  }
}

ActiveRecord.InverseOfAssociationRecursiveError = InverseOfAssociationRecursiveError;
ActiveRecord.HasManyThroughAssociationNotFoundError = HasManyThroughAssociationNotFoundError;
ActiveRecord.HasManyThroughAssociationPolymorphicSourceError =
  HasManyThroughAssociationPolymorphicSourceError;
ActiveRecord.HasManyThroughAssociationPolymorphicThroughError =
  HasManyThroughAssociationPolymorphicThroughError;
ActiveRecord.HasManyThroughAssociationPointlessSourceTypeError =
  HasManyThroughAssociationPointlessSourceTypeError;
ActiveRecord.HasOneThroughCantAssociateThroughCollection =
  HasOneThroughCantAssociateThroughCollection;
ActiveRecord.HasOneAssociationPolymorphicThroughError = HasOneAssociationPolymorphicThroughError;
ActiveRecord.HasManyThroughSourceAssociationNotFoundError =
  HasManyThroughSourceAssociationNotFoundError;
ActiveRecord.ThroughCantAssociateThroughHasOneOrManyReflection =
  ThroughCantAssociateThroughHasOneOrManyReflection;
ActiveRecord.HasManyThroughCantAssociateThroughHasOneOrManyReflection =
  HasManyThroughCantAssociateThroughHasOneOrManyReflection;
ActiveRecord.HasOneThroughCantAssociateThroughHasOneOrManyReflection =
  HasOneThroughCantAssociateThroughHasOneOrManyReflection;
ActiveRecord.AmbiguousSourceReflectionForThroughAssociation =
  AmbiguousSourceReflectionForThroughAssociation;
ActiveRecord.ThroughNestedAssociationsAreReadonly = ThroughNestedAssociationsAreReadonly;
ActiveRecord.HasManyThroughNestedAssociationsAreReadonly =
  HasManyThroughNestedAssociationsAreReadonly;
ActiveRecord.HasOneThroughNestedAssociationsAreReadonly =
  HasOneThroughNestedAssociationsAreReadonly;
