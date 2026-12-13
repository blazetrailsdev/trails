import type { SqlLiteral } from "./nodes/sql-literal.js";
import type { BoundSqlLiteral } from "./nodes/bound-sql-literal.js";
import { InsertManager } from "./insert-manager.js";
import { UpdateManager } from "./update-manager.js";
import { DeleteManager } from "./delete-manager.js";
import type { SelectManager } from "./select-manager.js";
import type { ArelNode } from "./arel.js";

export type UpdateValues =
  | [ArelNode, unknown][]
  | Map<ArelNode, unknown>
  | string
  | SqlLiteral
  | BoundSqlLiteral;

export interface Crud {
  compileInsert(values: [ArelNode, unknown][] | Map<ArelNode, unknown>): InsertManager;
  createInsert(): InsertManager;
  compileUpdate(values: UpdateValues, key?: ArelNode | ArelNode[] | null): UpdateManager;
  compileDelete(key?: ArelNode | ArelNode[] | null): DeleteManager;
}

export const Crud: Crud = {
  compileInsert(
    this: SelectManager,
    values: [ArelNode, unknown][] | Map<ArelNode, unknown>,
  ): InsertManager {
    const im = this.createInsert();
    im.insert(values);
    return im;
  },

  createInsert(): InsertManager {
    return new InsertManager();
  },

  compileUpdate(
    this: SelectManager,
    values: UpdateValues,
    key: ArelNode | ArelNode[] | null = null,
  ): UpdateManager {
    const um = new UpdateManager(this.source);
    um.set(values);
    um.take(this.limit);
    um.offset(this.offset);
    um.order(...this.orders);
    um.wheres = this.constraints;
    um.comment(this.comment());
    um.key = key;

    um.ast.groups = this["ctx"].groups;
    this["ctx"].havings.forEach((h) => um.having(h));
    return um;
  },

  compileDelete(this: SelectManager, key: ArelNode | ArelNode[] | null = null): DeleteManager {
    const dm = new DeleteManager(this.source);
    dm.take(this.limit);
    dm.offset(this.offset);
    dm.order(...this.orders);
    dm.wheres = this.constraints;
    dm.comment(this.comment());
    dm.key = key;
    dm.ast.groups = this["ctx"].groups;
    this["ctx"].havings.forEach((h) => dm.having(h));
    return dm;
  },
};
