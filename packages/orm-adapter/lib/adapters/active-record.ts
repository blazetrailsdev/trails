import { Base as ActiveRecordBase, VERSION } from "@blazetrails/activerecord";
import { onLoad } from "@blazetrails/activesupport";
import { eachPair, type Hash } from "@blazetrails/ruby-compat/hash";
import { extend } from "@blazetrails/ruby-compat/include";
import { rbModName } from "@blazetrails/ruby-compat/object";
import { Base } from "../base.js";
import { OrmAdapter } from "../orm-adapter.js";
import { ToAdapter } from "../to-adapter.js";

type Model = typeof ActiveRecordBase;
type Relation = ReturnType<Model["where"]>;
type Options = Record<string, unknown>;

export class ActiveRecord extends Base {
  declare readonly klass: Model;

  override columnNames(): string[] {
    return this.klass.columnNames();
  }

  override getBang(id: unknown): Promise<ActiveRecordBase> {
    return this.klass.find(this.wrapKey(id)) as Promise<ActiveRecordBase>;
  }

  override get(id: unknown): Promise<ActiveRecordBase | null> {
    return this.klass.where({ [this.klass.primaryKey as string]: this.wrapKey(id) }).first();
  }

  override findFirst(options: Options = {}): Promise<ActiveRecordBase | null> {
    return this.constructRelation(this.klass, options).first();
  }

  override findAll(options: Options = {}): Relation {
    return this.constructRelation(this.klass, options);
  }

  override createBang(attributes: Options = {}): Promise<ActiveRecordBase> {
    return this.klass.createBang(attributes) as Promise<ActiveRecordBase>;
  }

  override async destroy(object: unknown): Promise<true | false | null> {
    if (this.isValidObject(object)) {
      const destroyed = await (object as ActiveRecordBase).destroy();
      return destroyed != null && destroyed !== false ? true : destroyed;
    }
    return null;
  }

  /** @internal */
  protected constructRelation(relation: Model | Relation, options: Options): Relation {
    const [conditions, order, limit, offset] = this.extractConditionsBang(options);

    relation = (relation as Model).where(
      this.conditionsToFields(conditions as Options | Hash<string, unknown>),
    );
    if (order.length > 0) relation = relation.order(this.orderClause(order));
    if (limit != null && limit !== false) relation = relation.limit(limit as number);
    if (offset != null && offset !== false) {
      relation = relation.offset(offset as number);
    }

    return relation;
  }

  /** @internal */
  protected conditionsToFields(conditions: Options | Hash<string, unknown>): Options {
    const fields: Options = {};
    eachPair(conditions, (key: string, value: unknown) => {
      let assoc;
      if (
        value instanceof ActiveRecordBase &&
        (assoc = this.klass.reflectOnAssociation(key)) != null &&
        assoc.isBelongsTo()
      ) {
        const valueClass = value.constructor;
        if (VERSION.STRING < "3.1") {
          const legacy = assoc as unknown as { primaryKeyName: string };
          fields[legacy.primaryKeyName] = (value as unknown as Options)[
            valueClass.primaryKey as string
          ];
          if (assoc.options.polymorphic) {
            fields[assoc.options.foreignType as string] = rbModName(valueClass.baseClass);
          }
        } else {
          fields[assoc.foreignKey() as string] = (value as unknown as Options)[
            valueClass.primaryKey as string
          ];
          if (assoc.options.polymorphic) {
            fields[assoc.foreignType!] = rbModName(valueClass.baseClass);
          }
        }
      } else {
        fields[key] = value;
      }
    });
    return fields;
  }

  /** @internal */
  protected orderClause(order: [unknown, string][]): string {
    return order.map((pair) => `${pair[0] as string} ${pair[1]}`).join(",");
  }
}

OrmAdapter.ActiveRecord = ActiveRecord;

onLoad("active_record", function (this: Model & { OrmAdapter?: typeof ActiveRecord }) {
  extend(this, ToAdapter);
  this.OrmAdapter = ActiveRecord;
});
