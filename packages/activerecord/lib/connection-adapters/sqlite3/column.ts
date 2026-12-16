import "../../constants.sqlite3-column.generated.js";
import type { ValueType } from "@blazetrails/activemodel";
import { ConnectionAdapters } from "../../namespaces.js";
import { Column as BaseColumn } from "../column.js";
import type { ColumnCoder } from "../column.js";
import type { SqlTypeMetadata } from "../sql-type-metadata.js";
import { rbHash } from "@blazetrails/ruby-compat/rb-hash";
import { hashAref } from "@blazetrails/ruby-compat/hash";

export class Column extends BaseColumn {
  private _autoIncrement: boolean;
  rowid: boolean;
  private _generatedType: "stored" | "virtual" | null;

  /** @inventedArm if — PERMANENT */
  constructor(
    name: string,
    castType: ValueType | null,
    defaultValue: string | boolean | Uint8Array | null,
    sqlTypeMetadata: SqlTypeMetadata | null = null,
    null_: boolean = true,
    defaultFunction: string | null = null,
    options: {
      collation?: string | null;
      autoIncrement?: boolean;
      rowid?: boolean;
      generatedType?: "stored" | "virtual" | null;
    } = {},
  ) {
    super(name, castType, defaultValue, sqlTypeMetadata, null_, defaultFunction, options);
    this._autoIncrement = options.autoIncrement ?? false;
    this.rowid = options.rowid ?? false;
    this._generatedType = options.generatedType ?? null;
    if (new.target === Column) return this.deduplicate();
  }

  isAutoIncrement(): boolean {
    return this._autoIncrement;
  }

  isAutoIncrementedByDb(): boolean {
    return this.isAutoIncrement() || this.rowid;
  }

  isVirtual(): boolean {
    return this._generatedType != null;
  }

  isVirtualStored(): boolean {
    return this.isVirtual() && this._generatedType === "stored";
  }

  override get hasDefault(): boolean {
    return super.hasDefault && !this.isVirtual();
  }

  override equals(other: unknown): boolean {
    return (
      other instanceof Column &&
      super.equals(other) &&
      this.isAutoIncrement() === other.isAutoIncrement() &&
      this.rowid === other.rowid &&
      this.generatedType === other.generatedType
    );
  }

  override eql(other: unknown): boolean {
    return this.equals(other);
  }

  override hash(): number {
    return (
      rbHash(Column) ^
      rbHash(super.hash()) ^
      rbHash(this.isAutoIncrement()) ^
      rbHash(this.rowid) ^
      rbHash(this.isVirtual())
    );
  }

  /** @internal */
  protected get generatedType(): "stored" | "virtual" | null {
    return this._generatedType;
  }

  override initWith(coder: ColumnCoder): void {
    this._autoIncrement = hashAref(coder, "auto_increment") as boolean;
    super.initWith(coder);
  }

  override encodeWith(coder: ColumnCoder): void {
    coder["auto_increment"] = this._autoIncrement;
    super.encodeWith(coder);
  }
}

ConnectionAdapters.SQLite3.Column = Column;
