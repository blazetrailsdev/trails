import "../../constants.postgresql-column.generated.js";
import { ConnectionAdapters } from "../../namespaces.js";
import { Column as BaseColumn } from "../column.js";
import type { ColumnCoder } from "../column.js";
import type { ValueType } from "@blazetrails/activemodel";
import { TypeMetadata } from "./type-metadata.js";
import { isPresent } from "@blazetrails/activesupport";
import { rbHash } from "@blazetrails/ruby-compat/rb-hash";
import { rbStrSend } from "@blazetrails/ruby-compat/string/method-table";
import { hashAref } from "@blazetrails/ruby-compat/hash";

export class Column extends BaseColumn {
  private _serial: boolean;
  private _identity: string | null;
  private _generated: string | null;

  get oid(): number | null {
    return (this.sqlTypeMetadata as TypeMetadata | null)?.oid ?? null;
  }

  get fmod(): number | null {
    return (this.sqlTypeMetadata as TypeMetadata | null)?.fmod ?? null;
  }

  /** @inventedArm if — PERMANENT */
  constructor(
    name: string,
    castType: ValueType | null,
    defaultValue: string | Uint8Array | null,
    sqlTypeMetadata: TypeMetadata | null = null,
    null_: boolean = true,
    defaultFunction: string | null = null,
    options: {
      collation?: string | null;
      comment?: string | null;
      serial?: boolean;
      identity?: string | null;
      generated?: string | null;
    } = {},
  ) {
    super(name, castType, defaultValue, sqlTypeMetadata, null_, defaultFunction, {
      collation: options.collation,
      comment: options.comment,
    });
    this._serial = options.serial ?? false;
    this._identity = options.identity ?? null;
    this._generated = options.generated ?? null;
    if (new.target === Column) return this.deduplicate();
  }

  isIdentity(): boolean {
    return this._identity != null;
  }

  isSerial(): boolean {
    return this._serial;
  }

  override isAutoIncrementedByDb(): boolean {
    return this.isSerial() || this.isIdentity();
  }

  override isVirtual(): boolean {
    return isPresent(this._generated);
  }

  isVirtualStored(): boolean {
    return this._generated === "s";
  }

  override get hasDefault(): boolean {
    return super.hasDefault && !this.isVirtual();
  }

  get array(): boolean {
    return this.sqlTypeMetadata?.sqlType?.endsWith("[]") ?? false;
  }

  isArray(): boolean {
    return this.array;
  }

  isEnum(): boolean {
    return this.sqlTypeMetadata?.type === "enum";
  }

  override get sqlType(): string {
    return rbStrSend(super.sqlType!, "deleteSuffix", "[]")[0] as string;
  }

  override equals(other: unknown): boolean {
    return (
      other instanceof Column &&
      super.equals(other) &&
      this.isIdentity() === other.isIdentity() &&
      this.isSerial() === other.isSerial() &&
      this.isVirtual() === other.isVirtual()
    );
  }

  override eql(other: unknown): boolean {
    return this.equals(other);
  }

  override hash(): number {
    return (
      rbHash(Column) ^
      rbHash(super.hash()) ^
      rbHash(this.isIdentity()) ^
      rbHash(this.isSerial()) ^
      rbHash(this.isVirtual())
    );
  }

  override initWith(coder: ColumnCoder): void {
    this._serial = hashAref(coder, "serial") as boolean;
    this._identity = hashAref(coder, "identity") as string | null;
    this._generated = hashAref(coder, "generated") as string | null;
    super.initWith(coder);
  }

  override encodeWith(coder: ColumnCoder): void {
    coder["serial"] = this._serial;
    coder["identity"] = this._identity;
    coder["generated"] = this._generated;
    super.encodeWith(coder);
  }
}

ConnectionAdapters.PostgreSQL.Column = Column;
