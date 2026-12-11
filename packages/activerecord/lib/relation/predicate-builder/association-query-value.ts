import { rbFSend, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import type { Base } from "../../base.js";
import type { AssociationReflection } from "../../reflection.js";
import { ActiveRecord } from "../../namespaces.js";
import type { Relation } from "../../relation.js";
import { DeferredPluck } from "./deferred-distinct-pk-in.js";

export class AssociationQueryValue {
  private readonly _reflection: AssociationReflection;
  private readonly _value: unknown;

  constructor(reflection: AssociationReflection, value: unknown) {
    this._reflection = reflection;
    this._value = value;
  }

  /** @internal */
  private get reflection() {
    return this._reflection;
  }

  /** @internal */
  private get value() {
    return this._value;
  }

  queries(): (Record<string, unknown> | Map<unknown, unknown>)[] {
    const joinForeignKey = this.reflection.joinForeignKey;
    if (Array.isArray(joinForeignKey)) {
      const idList = this.ids();
      if (idList instanceof ActiveRecord.Relation) {
        return [
          new Map([[joinForeignKey, new DeferredPluck(idList, this.primaryKey() as string[])]]),
        ];
      }

      return idList.map((idsSet) =>
        Object.fromEntries(joinForeignKey.map((key, i) => [key, (idsSet as unknown[])[i] ?? null])),
      );
    } else {
      return [{ [joinForeignKey]: this.ids() }];
    }
  }

  /** @internal */
  private ids(): Relation<Base, boolean> | unknown[] {
    const value = this.value;
    if (value instanceof ActiveRecord.Relation) {
      let relation = value as Relation<Base, boolean>;
      if (this.isSelectClause()) relation = relation.select(this.primaryKey() as string);
      if (this.isPolymorphicClause()) {
        relation = relation.where({ [this.primaryType()!]: this.polymorphicName() });
      }
      return relation;
    } else if (Array.isArray(value)) {
      return value.map((v) => this.convertToId(v));
    } else {
      return [this.convertToId(value)];
    }
  }

  /** @internal */
  private primaryKey(): string | string[] {
    return this.reflection.joinPrimaryKey()!;
  }

  /** @internal */
  private primaryType(): string | null {
    return this.reflection.joinPrimaryType ?? null;
  }

  /** @internal */
  private polymorphicName(): string | null {
    return this.reflection.polymorphicName() ?? null;
  }

  /** @internal */
  private isPolymorphicClause(): boolean {
    return (
      this.primaryType() != null &&
      !Object.hasOwn((this.value as Relation<Base, boolean>).whereValuesHash(), this.primaryType()!)
    );
  }

  /** @internal */
  private isSelectClause(): boolean {
    return (this.value as Relation<Base, boolean>).selectValues.length === 0;
  }

  private convertToId(value: unknown): unknown {
    const primaryKey = this.primaryKey();
    if (Array.isArray(primaryKey)) {
      return primaryKey.map((attribute) => {
        if (value == null) return null;

        if (attribute === "id") {
          return (value as Base & { id_value: unknown }).id_value;
        } else {
          return rbFSend(value, attribute);
        }
      });
    } else if (rbObjRespondTo(value, primaryKey)) {
      return rbFSend(value, primaryKey);
    } else {
      return value;
    }
  }
}
