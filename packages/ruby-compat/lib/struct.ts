import { classpaths, TopLevel } from "./classpath.js";
import { ArgumentError } from "./argument-error.js";
import { FrozenError } from "./frozen-error.js";
import { Hash } from "./hash.js";
import { warn } from "./kernel-warn.js";
import { NameError } from "./name-error.js";
import { rbInspect, rbObjClassname } from "./object.js";
import { rbEql, rbEqual } from "./rb-equal.js";
import { rbHash } from "./rb-hash.js";
import { Thread } from "./thread.js";
import { TypeError } from "./type-error.js";

/**
 * An instance of a class built by `Struct.new` (`vendor/ruby/v3.3.11/struct.c:643`
 * `rb_struct_s_def`): the `RSTRUCT` whose members `rb_struct_equal`,
 * `rb_struct_eql` and `rb_struct_hash` walk.
 *
 * @noRailsEquivalent PERMANENT
 */
export interface StructInstance {
  members(): string[];
  initializeCopy(s: StructInstance): this;
  equals(other: unknown): boolean;
  eql(other: unknown): boolean;
  hash(): number;
  toA(): unknown[];
  toH(block?: (k: string, v: unknown) => [unknown, unknown]): Record<string, unknown>;
  inspect(): string;
  toS(): string;
}

const RSTRUCT = Symbol("RSTRUCT");

/** `id_members` (`vendor/ruby/v3.3.11/struct.c:35`), the list `num_members` reads. */
const MEMBERS = Symbol("__members__");

const structClasses = new WeakSet<object>();

/**
 * `RB_TYPE_P(s2, T_STRUCT)` (`vendor/ruby/v3.3.11/struct.c:1403`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function isStruct(value: unknown): value is StructInstance & object {
  if (typeof value !== "object" || value === null) return false;
  for (let proto = Object.getPrototypeOf(value); proto; proto = Object.getPrototypeOf(proto)) {
    if (structClasses.has(proto)) return true;
  }
  return false;
}

/**
 * `RSTRUCT_GET` (`vendor/ruby/v3.3.11/internal/struct.h:115`): the value in
 * slot `k`, read past any reader the class overrides.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rstructGet(st: StructInstance, k: number): unknown {
  return (st as unknown as { [RSTRUCT]: unknown[] })[RSTRUCT][k];
}

/**
 * `rb_struct_initialize` (`vendor/ruby/v3.3.11/struct.c:795`), over
 * `rb_struct_initialize_m` (`struct.c:742`). A JS call carries no keyword
 * splat, so `rb_keyword_given_p` is false and, with `keyword_init: nil`, a
 * sole Hash stays positional, as `Struct.new(:author).new({ ... })` passes it
 * (`vendor/jbuilder/v2.15.0/test/jbuilder_test.rb:722`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbStructInitialize(self: StructInstance, values: unknown[]): void {
  const klass = self.constructor as { keywordInit?(): boolean | null };
  const members = (self as StructInstance & { [MEMBERS]: readonly string[] })[MEMBERS];
  const n = members.length;
  const argc = values.length;
  const ptr: unknown[] = new Array(n).fill(null);
  (self as unknown as { [RSTRUCT]: unknown[] })[RSTRUCT] = ptr;
  if (argc === 0) return;

  const arg0 = values[0];
  const isHash = arg0 instanceof Hash;
  const isPlainHash =
    !isHash &&
    typeof arg0 === "object" &&
    arg0 !== null &&
    [Object.prototype, null].includes(Object.getPrototypeOf(arg0) as object | null);
  let keywordInit = false;
  switch (klass.keywordInit?.() ?? null) {
    default:
      if (argc > 1 || !(isHash || isPlainHash)) {
        throw new ArgumentError(`wrong number of arguments (given ${argc}, expected 0)`);
      }
      keywordInit = true;
      break;
    case false:
      break;
    case null:
      if (argc > 1 || !(isHash || isPlainHash)) {
        break;
      }
      keywordInit = false;
      break;
  }
  if (keywordInit) {
    let unknownKeywords: string[] | null = null;
    const pairs = isHash
      ? [...(arg0 as Hash<unknown, unknown>).entries()]
      : Object.entries(arg0 as object);
    for (const [k, val] of pairs) {
      const key = String(k);
      const i = members.indexOf(key);
      if (i < 0) {
        (unknownKeywords ??= []).push(key);
      } else {
        ptr[i] = val;
      }
    }
    if (unknownKeywords !== null) {
      throw new ArgumentError(`unknown keywords: ${unknownKeywords.join(", ")}`);
    }
  } else {
    if (n < argc) {
      throw new ArgumentError("struct size differs");
    }
    for (let i = 0; i < argc; i++) {
      ptr[i] = values[i];
    }
  }
}

/** `inspect_struct` (`vendor/ruby/v3.3.11/struct.c:952`). */
function inspectStruct(s: StructInstance, prefix: string, recur: boolean): string {
  const cname = rbInspect(s.constructor);
  let str = prefix;
  const first = cname[0];

  if (recur || first !== "#") {
    str += cname;
  }
  if (recur) {
    return str + ":...>";
  }

  const members = s.members();
  const len = members.length;

  for (let i = 0; i < len; i++) {
    if (i > 0) {
      str += ", ";
    } else if (first !== "#") {
      str += " ";
    }
    const slot = members[i];
    if (/^[\p{L}_\P{ASCII}][\p{L}\p{N}_\P{ASCII}]*$/u.test(slot)) {
      str += slot;
    } else {
      str += rbInspect(`:${slot}`);
    }
    str += "=";
    str += rbInspect(rstructGet(s, i));
  }
  str += ">";

  return str;
}

const recursion = new Map<string, [object, unknown][]>();

/**
 * `exec_recursive` (`vendor/ruby/v3.3.11/thread.c:5203`), which both
 * `rb_exec_recursive` (`:5268`) and `rb_exec_recursive_paired` (`:5279`) call:
 * a call already on the calling method's stack (`recursive_list_access`,
 * `:5066`) for `obj` and `pairid` runs `func` with `recur`.
 */
function execRecursive<A, R>(
  mid: string,
  func: (obj: StructInstance, arg: A, recur: boolean) => R,
  obj: StructInstance,
  pairid: unknown,
  arg: A,
): R {
  let list = recursion.get(mid);
  if (!list) recursion.set(mid, (list = []));
  if (list.some(([o, paired]) => o === obj && paired === pairid)) {
    return func(obj, arg, true);
  }
  list.push([obj, pairid]);
  try {
    return func(obj, arg, false);
  } finally {
    list.pop();
  }
}

function recursiveEqual(s: StructInstance, s2: StructInstance, recur: boolean): boolean {
  if (recur) return true;
  const len = (s as unknown as { [RSTRUCT]: unknown[] })[RSTRUCT].length;
  for (let i = 0; i < len; i++) {
    const result: unknown = rbEqual(rstructGet(s, i), rstructGet(s2, i));
    /** @inventedArm if — PERMANENT */
    if (result instanceof Promise) {
      throw new TypeError("== answered a promise for a Struct member: await its equals", {
        cause: new Thread(() => result),
      });
    }
    if (!result) return false;
  }
  return true;
}

function recursiveEql(s: StructInstance, s2: StructInstance, recur: boolean): boolean {
  if (recur) return true;
  const len = (s as unknown as { [RSTRUCT]: unknown[] })[RSTRUCT].length;
  for (let i = 0; i < len; i++) {
    if (!rbEql(rstructGet(s, i), rstructGet(s2, i))) return false;
  }
  return true;
}

/**
 * Ruby's `Struct` (`vendor/ruby/v3.3.11/struct.c:2166` `rb_cStruct`). `Struct.new`
 * returns the members' anonymous class, which `class X < Struct.new(...)`
 * inherits from. The values live in the instance's `RSTRUCT` slot and each
 * member is an accessor over it on the anonymous class, so a subclass reader
 * of the same name reaches the raw slot as `super.member`.
 *
 * @noRailsEquivalent PERMANENT
 */
export const Struct = {
  /**
   * `rb_struct_s_def` (`vendor/ruby/v3.3.11/struct.c:643`). A Ruby member is a
   * Symbol and the class name a String; both are JS strings, so a leading
   * capitalized String is the name `new_struct` (`struct.c:263`, inlined here)
   * checks and seats under `Struct`.
   *
   * @noRailsEquivalent PERMANENT
   */
  new<M extends string, T extends Record<M, unknown> = Record<M, unknown>>(
    ...args: M[] | [...M[], { keywordInit?: unknown }]
  ): (new (...values: unknown[]) => StructInstance & T) & { keywordInit(): boolean | null } {
    let name: string | null = null;
    let opt: { keywordInit?: unknown } | null = null;
    if (typeof args[0] === "string" && /^[\p{Lu}\p{Lt}]/u.test(args[0])) {
      name = args[0];
      args = args.slice(1) as M[];
    }
    const last = args.at(-1);
    if (typeof last === "object" && last !== null) {
      opt = last;
      args = args.slice(0, -1) as M[];
    }
    const memberNames = args as M[];
    let keywordInit: boolean | null = null;
    if (opt !== null) {
      const unknown = Object.keys(opt).filter((k) => k !== "keywordInit");
      if (unknown.length > 0) {
        throw new ArgumentError(
          `unknown keyword${unknown.length > 1 ? "s" : ""}: ${unknown.map((k) => `:${k}`).join(", ")}`,
        );
      }
      if (opt.keywordInit === undefined) {
        keywordInit = null;
      } else if (opt.keywordInit !== null && opt.keywordInit !== false) {
        keywordInit = true;
      } else {
        keywordInit = opt.keywordInit;
      }
    }
    const klass = class {
      /**
       * `rb_struct_s_keyword_init_p` (`vendor/ruby/v3.3.11/struct.c:345`).
       *
       * @noRailsEquivalent PERMANENT
       */
      static keywordInit(): boolean | null {
        return keywordInit;
      }

      [RSTRUCT]!: unknown[];

      /**
       * `struct_alloc` (`vendor/ruby/v3.3.11/struct.c:810`): every member starts `nil`.
       *
       * @noRailsEquivalent PERMANENT
       */
      static allocate(): object {
        const st = Object.create(this.prototype) as StructInstance;
        rbStructInitialize(st, []);
        return st;
      }

      /** `rb_struct_initialize_m` (`vendor/ruby/v3.3.11/struct.c:742`). */
      constructor(...values: unknown[]) {
        rbStructInitialize(this, values);
      }

      /**
       * `rb_struct_members_m` (`vendor/ruby/v3.3.11/struct.c:227`).
       *
       * @noRailsEquivalent PERMANENT
       */
      members(): string[] {
        return [...memberNames];
      }

      /**
       * `rb_struct_init_copy` (`vendor/ruby/v3.3.11/struct.c:1123`), whose
       * `OBJ_INIT_COPY` is `rb_obj_init_copy` (`vendor/ruby/v3.3.11/object.c:634`).
       *
       * @noRailsEquivalent PERMANENT
       */
      initializeCopy(s: StructInstance): this {
        if (this === s) return this;
        if (Object.isFrozen(this)) {
          throw new FrozenError(`can't modify frozen ${rbObjClassname(this)}: ${rbInspect(this)}`, {
            receiver: this,
          });
        }
        if (this.constructor !== s.constructor) {
          throw new TypeError("initialize_copy should take same class object");
        }
        if (this.members().length !== s.members().length) {
          throw new TypeError("struct size mismatch");
        }
        this[RSTRUCT] = [...(s as unknown as { [RSTRUCT]: unknown[] })[RSTRUCT]];
        return this;
      }

      /**
       * `rb_struct_equal` (`vendor/ruby/v3.3.11/struct.c:1400`).
       *
       * @noRailsEquivalent PERMANENT
       */
      equals(other: unknown): boolean {
        if (this === other) return true;
        if (!isStruct(other)) return false;
        if (this.constructor !== other.constructor) return false;
        return execRecursive("==", recursiveEqual, this, other, other);
      }

      /**
       * `rb_struct_eql` (`vendor/ruby/v3.3.11/struct.c:1481`).
       *
       * @noRailsEquivalent PERMANENT
       */
      eql(other: unknown): boolean {
        if (this === other) return true;
        if (!isStruct(other)) return false;
        if (this.constructor !== other.constructor) return false;
        return execRecursive("eql?", recursiveEql, this, other, other);
      }

      /**
       * `rb_struct_hash` (`vendor/ruby/v3.3.11/struct.c:1432`).
       *
       * @noRailsEquivalent PERMANENT
       */
      hash(): number {
        return rbHash([this.constructor, ...this[RSTRUCT]]);
      }

      /**
       * `rb_struct_inspect` (`vendor/ruby/v3.3.11/struct.c:1009`).
       *
       * @noRailsEquivalent PERMANENT
       */
      inspect(): string {
        return execRecursive("inspect", inspectStruct, this, null, "#<struct ");
      }

      /**
       * `Struct#to_s`, an alias of `inspect` (`vendor/ruby/v3.3.11/struct.c:2194`).
       *
       * @noRailsEquivalent PERMANENT
       */
      toS(): string {
        return this.inspect();
      }

      /**
       * `rb_struct_to_a` (`vendor/ruby/v3.3.11/struct.c:1028`).
       *
       * @noRailsEquivalent PERMANENT
       */
      toA(): unknown[] {
        return [...this[RSTRUCT]];
      }

      /**
       * `rb_struct_to_h` (`vendor/ruby/v3.3.11/struct.c:1057`).
       *
       * @noRailsEquivalent PERMANENT
       */
      toH(block?: (k: string, v: unknown) => [unknown, unknown]): Record<string, unknown> {
        const h: Record<string, unknown> = {};
        const members = this.members();
        for (let i = 0; i < this[RSTRUCT].length; i++) {
          const k = members[i];
          const v = this[RSTRUCT][i];
          if (block) {
            const pair = block(k, v);
            h[pair[0] as string] = pair[1];
          } else {
            h[k] = v;
          }
        }
        return h;
      }
    };
    memberNames.forEach((member, i) => {
      Object.defineProperty(klass.prototype, member, {
        /** `define_aref_method` (`vendor/ruby/v3.3.11/struct.c:283`). */
        get(this: InstanceType<typeof klass>) {
          return this[RSTRUCT][i];
        },
        /** `define_aset_method` (`vendor/ruby/v3.3.11/struct.c:289`), behind `rb_struct_modify` (`:246`). */
        set(this: InstanceType<typeof klass>, val: unknown) {
          if (Object.isFrozen(this)) {
            throw new FrozenError(
              `can't modify frozen ${rbObjClassname(this)}: ${rbInspect(this)}`,
              { receiver: this },
            );
          }
          this[RSTRUCT][i] = val;
        },
        configurable: true,
      });
    });
    structClasses.add(klass.prototype);
    Object.defineProperty(klass.prototype, MEMBERS, { value: memberNames });
    Object.defineProperty(klass, "name", { value: "" });
    if (name !== null) {
      if (!/^[\p{Lu}\p{Lt}][\p{L}\p{N}_]*$/u.test(name)) {
        throw new NameError(`identifier ${name} needs to be constant`, name, { receiver: Struct });
      }
      if (Object.hasOwn(Struct, name)) {
        warn(`redefining constant Struct::${name}`, { uplevel: 1 });
        delete (Struct as unknown as Record<string, unknown>)[name];
      }
      (Struct as unknown as Record<string, unknown>)[name] = klass;
      classpaths.set(klass, { path: `Struct::${name}`, permanent: true });
    }
    return klass as unknown as (new (...values: unknown[]) => StructInstance & T) & {
      keywordInit(): boolean | null;
    };
  },
};

classpaths.set(Struct, { path: "Struct", permanent: true });
TopLevel.Struct = Struct;

/**
 * Ruby's `Data` (`vendor/ruby/v3.3.11/struct.c:2215`): an immutable value
 * object whose members are set once, by position or by keyword.
 *
 * @noRailsEquivalent PERMANENT
 */
export class Data {
  [member: string]: unknown;

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  static readonly _members: readonly string[] = [];

  /**
   * `rb_data_s_def` (`vendor/ruby/v3.3.11/struct.c:1669`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static define(...members: string[]): typeof Data {
    return class extends Data {
      static override readonly _members = members;
    };
  }

  /**
   * `rb_data_s_members_m` (`vendor/ruby/v3.3.11/struct.c:1724`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static members(): string[] {
    return [...this._members];
  }

  /**
   * `rb_data_s_new` (`vendor/ruby/v3.3.11/struct.c:305`) then
   * `rb_data_initialize_m` (`struct.c:1777`). A lone plain-object argument is
   * the keyword arm.
   *
   * @noRailsEquivalent PERMANENT
   */
  constructor(...args: unknown[]) {
    const members = (this.constructor as typeof Data)._members;
    let argHash: Record<string, unknown>;
    if (
      args.length === 1 &&
      typeof args[0] === "object" &&
      args[0] !== null &&
      [Object.prototype, null].includes(Object.getPrototypeOf(args[0]))
    ) {
      argHash = args[0] as Record<string, unknown>;
    } else {
      if (args.length > members.length) {
        throw new ArgumentError(
          `wrong number of arguments (given ${args.length}, expected 0..${members.length})`,
        );
      }
      argHash = {};
      args.forEach((v, i) => (argHash[members[i]] = v));
    }
    const missing = members.filter((k) => !Object.hasOwn(argHash, k));
    if (missing.length > 0) {
      throw new ArgumentError(
        `missing keyword${missing.length > 1 ? "s" : ""}: ${missing.map((k) => `:${k}`).join(", ")}`,
      );
    }
    const unknown = Object.keys(argHash).filter((k) => !members.includes(k));
    for (const k of members) this[k] = argHash[k];
    Object.freeze(this);
    if (unknown.length > 0) {
      throw new ArgumentError(
        `unknown keyword${unknown.length > 1 ? "s" : ""}: ${unknown.map((k) => `:${k}`).join(", ")}`,
      );
    }
  }

  /**
   * `rb_data_members_m` (`vendor/ruby/v3.3.11/struct.c:2236`).
   *
   * @noRailsEquivalent PERMANENT
   */
  members(): string[] {
    return (this.constructor as typeof Data).members();
  }

  /**
   * `rb_data_to_h` (`vendor/ruby/v3.3.11/struct.c:2234`).
   *
   * @noRailsEquivalent PERMANENT
   */
  toH(): Record<string, unknown> {
    const h: Record<string, unknown> = {};
    for (const k of this.members()) h[k] = this[k];
    return h;
  }

  /**
   * `rb_data_equal` (`vendor/ruby/v3.3.11/struct.c:2228`).
   *
   * @noRailsEquivalent PERMANENT
   */
  equals(other: unknown): boolean {
    if (this === other) return true;
    if (!(other instanceof Data) || other.constructor !== this.constructor) return false;
    return execRecursive(
      "==",
      (d, o: Data, recur) =>
        recur ||
        this.members().every((k) => {
          const result: unknown = rbEqual((d as unknown as Data)[k], o[k]);
          /** @inventedArm if — PERMANENT */
          if (result instanceof Promise) {
            throw new TypeError("== answered a promise for a Data member: await its equals", {
              cause: new Thread(() => result),
            });
          }
          return result as boolean;
        }),
      this as unknown as StructInstance,
      other,
      other,
    );
  }

  /**
   * `rb_data_eql` (`vendor/ruby/v3.3.11/struct.c:2229`).
   *
   * @noRailsEquivalent PERMANENT
   */
  eql(other: unknown): boolean {
    if (this === other) return true;
    if (!(other instanceof Data) || other.constructor !== this.constructor) return false;
    return execRecursive(
      "eql?",
      (d, o: Data, recur) =>
        recur || this.members().every((k) => rbEql((d as unknown as Data)[k], o[k])),
      this as unknown as StructInstance,
      other,
      other,
    );
  }

  /**
   * `rb_data_hash` (`vendor/ruby/v3.3.11/struct.c:2230`).
   *
   * @noRailsEquivalent PERMANENT
   */
  hash(): number {
    return rbHash([this.constructor, ...this.members().map((k) => this[k])]);
  }

  /**
   * `rb_data_inspect` (`vendor/ruby/v3.3.11/struct.c:1887`).
   *
   * @noRailsEquivalent PERMANENT
   */
  inspect(): string {
    const name = rbObjClassname(this);
    const fields = this.members()
      .map((k) => `${k}=${rbInspect(this[k])}`)
      .join(", ");
    return `#<data ${name ? `${name} ` : ""}${fields}>`;
  }
}

classpaths.set(Data, { path: "Data", permanent: true });
TopLevel.Data = Data;
