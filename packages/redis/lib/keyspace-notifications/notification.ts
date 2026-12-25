import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { rbHash } from "@blazetrails/ruby-compat/rb-hash";

export class Notification {
  static readonly FAMILIES = Object.freeze([
    "keyspace",
    "keyevent",
    "subkeyspace",
    "subkeyevent",
    "subkeyspaceitem",
    "subkeyspaceevent",
  ] as const);

  readonly family: string;
  readonly db: number | string;
  readonly event: string;
  readonly key: string;
  readonly subkeys: readonly string[];
  readonly channel: string;
  readonly payload: string;
  readonly pattern: string | null;

  /** @inventedArm rbGetKwargs — PERMANENT */
  constructor({
    family,
    db,
    event,
    key,
    channel,
    payload,
    subkeys = [],
    pattern = null,
    ...rest
  }: {
    family: string;
    db: number | string;
    event: string;
    key: string;
    channel: string;
    payload: string;
    subkeys?: string[];
    pattern?: string | null;
  }) {
    rbGetKwargs(rest, []);
    this.family = family;
    this.db = this.frozenCopy(db);
    this.event = this.frozenCopy(event);
    this.key = this.frozenCopy(key);
    this.subkeys = Object.freeze(subkeys.map((subkey) => this.frozenCopy(subkey)));
    this.channel = this.frozenCopy(channel);
    this.payload = this.frozenCopy(payload);
    this.pattern = this.frozenCopy(pattern);
    Object.freeze(this);
  }

  subkey(): string | null {
    return this.subkeys[0] ?? null;
  }

  isSubkeyFamily(): boolean {
    return this.family !== "keyspace" && this.family !== "keyevent";
  }

  toH(): {
    family: string;
    db: number | string;
    event: string;
    key: string;
    subkeys: readonly string[];
    channel: string;
    payload: string;
    pattern: string | null;
  } {
    return {
      family: this.family,
      db: this.db,
      event: this.event,
      key: this.key,
      subkeys: this.subkeys,
      channel: this.channel,
      payload: this.payload,
      pattern: this.pattern,
    };
  }

  equals(other: unknown): boolean {
    return other instanceof Notification && rbEqual(this.toH(), other.toH());
  }

  eql(other: unknown): boolean {
    return this.equals(other);
  }

  hash(): number {
    return rbHash(this.toH());
  }

  /** @internal */
  private frozenCopy<T>(value: T): T {
    return value == null || Object.isFrozen(value) ? value : Object.freeze(rbObjDup(value));
  }
}
