import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { rbModName, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { rbHash } from "@blazetrails/ruby-compat/rb-hash";
import { rbStrRpartition } from "@blazetrails/ruby-compat/string/sub";
import { stringValue } from "@blazetrails/ruby-compat/string/support";

export class SyncVersion {
  static readonly HEADER = "flipper-sync-version";

  static readonly KEY = "__flipper_sync_version__";

  readonly scope: string;
  readonly number: number | bigint;

  static fromHeader(scope: unknown, value: unknown): SyncVersion | null {
    const number = kernelInteger(stringValue(rbObjAsString(value)), 10, { exception: false });
    return number != null ? new this(scope, number) : null;
  }

  static parse(value: unknown): SyncVersion | null {
    const [scope, , number] = rbStrRpartition(stringValue(rbObjAsString(value)), ":");
    return scope !== "" ? this.fromHeader(scope, number) : null;
  }

  constructor(scope: unknown, number: number | bigint) {
    this.scope = stringValue(rbObjAsString(scope));
    this.number = number;
  }

  isOlderThan(other: SyncVersion | null | undefined): boolean {
    if (other == null) return false;
    return this.scope === other.scope && this.number < other.number;
  }

  equals(other: unknown): boolean {
    return (
      other instanceof SyncVersion &&
      this.scope === other.scope &&
      rbEqual(this.number, other.number)
    );
  }
  declare eql: SyncVersion["equals"];

  hash(): number {
    return rbHash([this.scope, this.number]);
  }

  toString(): string {
    return `${this.scope}:${this.number}`;
  }

  inspect(): string {
    return `#<${rbModName(this.constructor)} ${this}>`;
  }
}

SyncVersion.prototype.eql = SyncVersion.prototype.equals;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => SyncVersion, null, "Flipper::SyncVersion"]]);
