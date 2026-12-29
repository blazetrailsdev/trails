import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { callerLocations, classAttribute, constantize, camelize } from "@blazetrails/activesupport";
import { Base, type Relation } from "@blazetrails/activerecord";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { except, fetch } from "@blazetrails/ruby-compat/hash";
import { include } from "@blazetrails/ruby-compat/include";
import { format } from "@blazetrails/ruby-compat/kernel-format";
import {
  isPlainHash,
  rbFSend,
  rbInspect,
  rbModAttrReader,
  rbModAttrWriter,
  rbObjAsString,
  rtest,
} from "@blazetrails/ruby-compat/object";
import { Error } from "./errors.js";
import { PaperTrail } from "./namespaces.js";
import type { RecordTrail } from "./record-trail.js";
import type { VersionClass } from "./version-concern.js";

type Awaitable<T> = T | Promise<T>;

type Condition = { call(record: Base): Awaitable<unknown> }["call"];

type AttributeOption = string | Record<string, Condition>;

/** @noRailsEquivalent PERMANENT */
export interface VersionsOptions {
  name?: string | null;
  className?: string;
  scope?(this: Relation<Base>): Relation<Base>;
  [option: string]: unknown;
}

/** @noRailsEquivalent PERMANENT */
export interface PaperTrailOptions {
  on?: string | string[];
  ignore?: AttributeOption | AttributeOption[];
  only?: AttributeOption | AttributeOption[];
  skip?: string | string[];
  if?: Condition;
  unless?: Condition;
  meta?: Record<string, unknown>;
  limit?: number | null;
  versions?: string | VersionsOptions;
  version?: string;
  className?: string;
  synchronizeVersionCreationTimestamp?: boolean;
  [option: string]: unknown;
}

/** @noRailsEquivalent PERMANENT */
export type PaperTrailRecord = Base & {
  paperTrail: RecordTrail;
  paperTrailOptions: PaperTrailOptions;
  paperTrailEvent: string | null;
  constructor: typeof Base;
};

type SetupOptions = PaperTrailOptions & { versions: VersionsOptions };

export class ModelConfig {
  static readonly E_CANNOT_RECORD_AFTER_DESTROY =
    "paper_trail.on_destroy(:after) is incompatible with ActiveRecord's\n" +
    "belongs_to_required_by_default. Use on_destroy(:before)\n" +
    "or disable belongs_to_required_by_default.\n";
  static readonly E_HPT_ABSTRACT_CLASS =
    "An application model (%s) has been configured to use PaperTrail (via " +
    "`has_paper_trail`), but the version model it has been told to use (%s) is " +
    "an `abstract_class`. This could happen when an advanced feature called " +
    "Custom Version Classes (http://bit.ly/2G4ch0G) is misconfigured. When all " +
    "version classes are custom, PaperTrail::Version is configured to be an " +
    "`abstract_class`. This is fine, but all application models must be " +
    "configured to use concrete (not abstract) version models.";
  static readonly DPR_PASSING_ASSOC_NAME_DIRECTLY_TO_VERSIONS_OPTION =
    "Passing versions association name as `has_paper_trail versions: %{versions_name}` " +
    "is deprecated. Use `has_paper_trail versions: {name: %{versions_name}}` instead. " +
    "The hash you pass to `versions:` is now passed directly to `has_many`.";
  static readonly DPR_CLASS_NAME_OPTION =
    "Passing Version class name as `has_paper_trail class_name: %{class_name}` " +
    "is deprecated. Use `has_paper_trail versions: {class_name: %{class_name}}` " +
    "instead. The hash you pass to `versions:` is now passed directly to `has_many`.";

  private readonly _modelClass: typeof Base;
  private _versionClass?: VersionClass;

  constructor(modelClass: typeof Base) {
    this._modelClass = modelClass;
  }

  onCreate(): void {
    this._modelClass.afterCreate(async (r) => {
      const { paperTrail } = r as PaperTrailRecord;
      if (await paperTrail.isSaveVersion()) await paperTrail.recordCreate();
    });
    this.appendOptionUniquely("on", "create");
  }

  onDestroy(recordingOrder: "before" | "after" = "before"): void {
    this.assertValidRecordingOrderForOnDestroy(recordingOrder);
    rbFSend(this._modelClass, `${recordingOrder}Destroy`, async (r: PaperTrailRecord) => {
      if (!(await r.paperTrail.isSaveVersion())) return;
      await r.paperTrail.recordDestroy(recordingOrder);
    });
    this.appendOptionUniquely("on", "destroy");
  }

  onUpdate(): void {
    this._modelClass.beforeSave((r) => {
      (r as PaperTrailRecord).paperTrail.resetTimestampAttrsForUpdateIfNeeded();
    });
    this._modelClass.afterUpdate(async (r) => {
      const { paperTrail } = r as PaperTrailRecord;
      if (await paperTrail.isSaveVersion()) {
        await paperTrail.recordUpdate({ force: false, inAfterCallback: true, isTouch: false });
      }
    });
    this._modelClass.afterUpdate((r) => {
      (r as PaperTrailRecord).paperTrail.clearVersionInstance();
    });
    this.appendOptionUniquely("on", "update");
  }

  onTouch(): void {
    this._modelClass.afterTouch(async (r) => {
      const { paperTrail } = r as PaperTrailRecord;
      if (await paperTrail.isSaveVersion()) {
        await paperTrail.recordUpdate({ force: false, inAfterCallback: true, isTouch: true });
      }
    });
  }

  setup(options: PaperTrailOptions = {}): void {
    options.on ??= ["create", "update", "destroy", "touch"];
    options.on = rbFArray(options.on) as string[];
    include(this._modelClass, PaperTrail.Model.InstanceMethods);
    this.setupOptions(options);
    this.setupAssociations(options);
    this._modelClass.afterRollback((r) => {
      (r as PaperTrailRecord).paperTrail.clearRolledBackVersions();
    });
    this.setupCallbacksFromOptions(options.on);
  }

  get versionClass(): VersionClass {
    return (this._versionClass ??= constantize(this._modelClass.versionClassName) as VersionClass);
  }

  /** @internal */
  private appendOptionUniquely(option: string, value: string): void {
    const collection = fetch(
      this._modelClass.paperTrailOptions as Record<string, string[]>,
      option,
    ) as string[];
    if (collection.includes(value)) return;
    collection.push(value);
  }

  /** @internal */
  private assertConcreteActiverecordClass(className: string): void {
    if ((constantize(className) as typeof Base).isAbstractClass()) {
      throw new Error(format(ModelConfig.E_HPT_ABSTRACT_CLASS, this._modelClass, className));
    }
  }

  /** @internal */
  private assertValidRecordingOrderForOnDestroy(recordingOrder: string): void {
    if (!["after", "before"].includes(rbObjAsString(recordingOrder))) {
      throw new ArgumentError('recording order can only be "after" or "before"');
    }

    if (rbObjAsString(recordingOrder) === "after" && this.isCannotRecordAfterDestroy()) {
      throw new Error(ModelConfig.E_CANNOT_RECORD_AFTER_DESTROY);
    }
  }

  /** @internal */
  private isCannotRecordAfterDestroy(): boolean {
    return !!Base.belongsToRequiredByDefault;
  }

  /** @internal */
  private checkVersionClassName(options: SetupOptions): void {
    classAttribute.call(this._modelClass, "versionClassName");
    if (rtest(options.className)) {
      const caller = callerLocations(1);
      PaperTrail.deprecator().warn(
        format(ModelConfig.DPR_CLASS_NAME_OPTION, { ":class_name": rbInspect(options.className) }),
        caller,
      );
      options.versions.className = options.className;
    }
    this._modelClass.versionClassName = options.versions.className ?? "PaperTrail::Version";
    this.assertConcreteActiverecordClass(this._modelClass.versionClassName);
  }

  /** @internal */
  private checkVersionsAssociationName(options: SetupOptions): void {
    classAttribute.call(this._modelClass, "versionsAssociationName");
    this._modelClass.versionsAssociationName = options.versions.name ?? "versions";
  }

  /** @internal */
  private defineHasManyVersions(options: PaperTrailOptions): void {
    options = this.ensureVersionsOptionIsHash(options);
    this.checkVersionClassName(options as SetupOptions);
    this.checkVersionsAssociationName(options as SetupOptions);
    const scope = this.getVersionsScope(options as SetupOptions);
    this._modelClass.hasMany(this._modelClass.versionsAssociationName, scope, {
      className: this._modelClass.versionClassName,
      as: "item",
      ...except(options.versions as Record<string, unknown>, "name", "scope"),
    });
  }

  /** @internal */
  private ensureVersionsOptionIsHash(options: PaperTrailOptions): SetupOptions {
    if (!isPlainHash(options.versions)) {
      if (rtest(options.versions)) {
        const caller = callerLocations(1);
        PaperTrail.deprecator().warn(
          format(ModelConfig.DPR_PASSING_ASSOC_NAME_DIRECTLY_TO_VERSIONS_OPTION, {
            ":versions_name": rbInspect(options.versions),
          }),
          caller,
        );
      }
      options.versions = {
        name: options.versions,
      };
    }
    return options as SetupOptions;
  }

  /** @internal */
  private eventAttributeOption(
    optionName: "ignore" | "skip" | "only",
  ): (string | Record<string, Condition>)[] {
    return [this._modelClass.paperTrailOptions![optionName]]
      .flat(Infinity)
      .filter((attr) => attr != null)
      .map((attr) =>
        isPlainHash(attr)
          ? (attr as Record<string, Condition>)
          : isSymbol(attr)
            ? symbolToS(attr)
            : rbObjAsString(attr),
      );
  }

  /** @internal */
  private getVersionsScope(options: SetupOptions): (this: Relation<Base>) => Relation<Base> {
    return (
      options.versions.scope ??
      function (this: Relation<Base>) {
        return this.order((this.model as unknown as VersionClass).timestampSortOrder());
      }
    );
  }

  /** @internal */
  private setupAssociations(options: PaperTrailOptions): void {
    classAttribute.call(this._modelClass, "versionAssociationName");
    this._modelClass.versionAssociationName = options.version ?? "version";

    rbModAttrReader(this._modelClass, this._modelClass.versionAssociationName);
    rbModAttrWriter(this._modelClass, this._modelClass.versionAssociationName);
    rbModAttrReader(this._modelClass, "paperTrailEvent");
    rbModAttrWriter(this._modelClass, "paperTrailEvent");

    this.defineHasManyVersions(options);
  }

  /** @internal */
  private setupCallbacksFromOptions(optionsOn: string[] = []): void {
    for (const event of optionsOn) {
      rbFSend(this, `on${camelize(event)}`);
    }
  }

  /** @internal */
  private setupOptions(options: PaperTrailOptions): void {
    classAttribute.call(this._modelClass, "paperTrailOptions");
    const paperTrailOptions = (this._modelClass.paperTrailOptions = { ...options });

    for (const k of ["ignore", "skip", "only"] as const) {
      paperTrailOptions[k] = this.eventAttributeOption(k) as string[];
    }

    paperTrailOptions.meta ??= {};
  }
}
