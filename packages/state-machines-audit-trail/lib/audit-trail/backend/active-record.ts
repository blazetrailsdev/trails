import {
  Base,
  RecordInvalid,
  RecordNotSaved,
  Rollback,
  StatementInvalid,
} from "@blazetrails/activerecord";
import { camelize, foreignKey, tableize, toSentence } from "@blazetrails/activesupport";
import { slice } from "@blazetrails/ruby-compat/hash";
import { rbModName } from "@blazetrails/ruby-compat/object";
import { isMethodDefined } from "@blazetrails/state-machines/helper-module";
import type { Transition } from "@blazetrails/state-machines/transition";
import "@blazetrails/state-machines-activerecord";
import { Backend, type BackendOptions, type Fields } from "../backend.js";
import type { InitialTransition } from "../journal.js";

export class RecordNotAudited extends RecordNotSaved {
  readonly auditRecord: Base | null;

  constructor(
    owner: object,
    auditRecord: Base | null,
    reason: string = toSentence(auditRecord!.errors.fullMessages),
  ) {
    super(`Failed to write the audit trail: ${reason}`, owner);
    this.name = "StateMachines::AuditTrail::RecordNotAudited";
    this.auditRecord = auditRecord;
  }
}

export class ActiveRecord extends Backend {
  static readonly TRANSITION_FIELDS = Object.freeze(["event", "from", "to"] as const);

  private _association: string;

  constructor(
    transitionClass: typeof Base | string,
    ownerClass: typeof Base,
    options: BackendOptions = {},
  ) {
    super(transitionClass, ownerClass, options);
    const className =
      typeof transitionClass === "string" ? transitionClass : rbModName(transitionClass)!;
    this._association = camelize(tableize(className).split("/").at(-1)!, false);
    const assocOptions: Record<string, unknown> = {
      className,
      dependent: "destroy",
      ...slice(options as Record<string, unknown>, "as", "dependent"),
    };
    if (assocOptions.as == null) {
      assocOptions.foreignKey ??= foreignKey(rbModName(ownerClass.baseClass)!);
    }
    if (ownerClass.reflectOnAssociation(this._association) == null) {
      ownerClass.hasMany(this._association, assocOptions);
    }
  }

  override async log(object: Base, transition: Transition | InitialTransition): Promise<unknown> {
    try {
      return await super.log(object, transition);
    } catch (e) {
      if (!(e instanceof RecordInvalid || e instanceof Rollback)) throw e;
      object.errors.add(this._association, ":invalid");
      throw Object.assign(new RecordNotAudited(object, null, e.message), { cause: e });
    }
  }

  override async persist(object: Base, fields: Fields): Promise<Base> {
    const association = object.association(this._association);
    const record = new association.klass({
      ...association.scope().scopeForCreate(),
      ...fields,
    });
    association.setInverseInstance(record);
    let saved: boolean | undefined;
    try {
      saved = await record.save();
    } catch (e) {
      if (!(e instanceof StatementInvalid)) throw e;
      object.errors.add(this._association, ":invalid");
      throw Object.assign(new RecordNotAudited(object, record, e.message), { cause: e });
    }
    if (!saved) {
      object.errors.add(this._association, ":invalid");
      throw new RecordNotAudited(object, record);
    }

    if (association.isLoaded()) association.reset();
    return record;
  }

  /**
   * @internal
   * @inventedArm ensureSchemaLoaded — PERMANENT
   */
  protected override async transitionFields(
    object: Base,
    transition: Transition | InitialTransition,
  ): Promise<Fields> {
    const fields = await super.transitionFields(object, transition);
    const { klass } = object.association(this._association);
    await klass.ensureSchemaLoaded();
    if (!klass.columnNames().includes("namespace")) delete fields.namespace;
    for (const field of ActiveRecord.TRANSITION_FIELDS) {
      if (!this.isWritable(klass, field)) delete fields[field];
    }
    return fields;
  }

  /** @internal */
  private isWritable(klass: typeof Base, field: string): boolean {
    return klass.hasAttribute(field) || isMethodDefined(klass.prototype, `${field}=`);
  }
}

Backend.ActiveRecord = ActiveRecord;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => ActiveRecord, null, "StateMachines::AuditTrail::Backend::ActiveRecord"],
  [() => RecordNotAudited, null, "StateMachines::AuditTrail::RecordNotAudited"],
]);
