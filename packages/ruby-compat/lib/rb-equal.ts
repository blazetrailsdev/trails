import { rbCDate, rbCString, rbObjClass, rbObjIsProc, rbObjRespondTo, rtest } from "./object.js";
import { isModuleObject } from "./classpath.js";
import { rbRegEqual } from "./regexp.js";
import { Thread } from "./thread.js";
import { TypeError } from "./type-error.js";
import { temporalTag, widenPlainDate } from "./temporal-tag.js";

/**
 * Ruby's `rb_equal` (`vendor/ruby/v3.3.11/object.c:147`) — the C primitive behind every `==` send: identity first,
 * then the receiver's own `==`. Ported callers (`Range#==`'s endpoint
 * comparison, `Duration#==`'s non-Duration arm) all need the same dispatch,
 * and JS `===` only covers its first arm.
 *
 * `rb_str_equal` (`vendor/ruby/v3.3.11/string.c:3742`) compares a UTF-8 String
 * with a binary one, whose seat is a `Uint8Array`, only where
 * `rb_str_comparable` (`string.c:3671`) allows it, which is when one of them is
 * 7-bit, and then by their bytes.
 *
 * @nativeForm `a === b` maxArgs=2 kinds=string,number
 * @noRailsEquivalent PERMANENT — `rb_equal` is a C primitive
 *   (`vendor/ruby/v3.3.11/object.c:147`), not a
 *   Ruby method, so it has no counterpart file; JS has no `==` send at all, so
 *   one copy serves every ported `==`.
 */
export function rbEqual(a: unknown, b: unknown): boolean {
  return equalOrEql(a, b, false);
}

/**
 * Ruby's `rb_eql` (`vendor/ruby/v3.3.11/object.c:159`) — the C primitive behind every
 * `eql?` send, and the equality a Hash keys on. It is `rb_equal` with one arm
 * removed: `Kernel#eql?` defaults to `rb_obj_equal`
 * (`vendor/ruby/v3.3.11/object.c:4374`), identity, so a class that defines `==` and no
 * `eql?` is `eql?` only to itself, where `==` may answer true. The value
 * classes that override it — String, Array, Hash, Integer, Date, Time — are
 * shared with `rb_equal` and compare the same, which is why MRI threads the
 * difference as a flag through one body (`hash_equal`'s `int eql`,
 * `vendor/ruby/v3.3.11/hash.c:3746`) rather than writing the walk twice.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — `rb_eql` is a C primitive
 *   (`vendor/ruby/v3.3.11/object.c:159`), not a Ruby method, so it has no counterpart
 *   file; JS has no `eql?` send at all, so one copy serves every ported
 *   `eql?`.
 */
export function rbEql(a: unknown, b: unknown): boolean {
  return equalOrEql(a, b, true);
}

/**
 * `rb_equal` (`vendor/ruby/v3.3.11/object.c:147`) and `rb_eql`
 * (`object.c:159`) over one body, the way `hash_equal`
 * (`vendor/ruby/v3.3.11/hash.c:3746`) carries both behind its `int eql`.
 */
function equalOrEql(a: unknown, b: unknown, eql: boolean): boolean {
  if (a === b || (eql && Object.is(a, b))) return true;
  if (a == null || b == null) return false;
  const type = typeof a;
  if (type !== "object") {
    if (type === typeof b && type !== "function") return false;
  } else if (
    _isOrdinary(a) &&
    typeof (a as { equals?: unknown }).equals !== "function" &&
    typeof (a as { eql?: unknown }).eql !== "function"
  ) {
    return false;
  }
  if (a instanceof Set && b instanceof Set) {
    if (a.size !== b.size) return false;
    const members = [...a];
    return [...b].every((o) => a.has(o) || members.some((m) => equalOrEql(m, o, true)));
  }
  if (a instanceof String || b instanceof String) {
    return equalOrEql(
      a instanceof String ? a.valueOf() : a,
      b instanceof String ? b.valueOf() : b,
      eql,
    );
  }
  if (typeof a === "string" && b instanceof Uint8Array) {
    return a.length === b.length && b.every((byte, i) => byte < 0x80 && byte === a.charCodeAt(i));
  }
  if (a instanceof Uint8Array && typeof b === "string") return equalOrEql(b, a, eql);
  /* A `Uint8Array` stands in for a Ruby binary String (the representation
     `ActiveModel::Type::Binary#cast` produces, binary.rb:20-27). `rb_str_equal`
     (`vendor/ruby/v3.3.11/string.c:3742`) compares two of them by their bytes,
     and asks a non-String `other == self` only when it answers `to_str`;
     `rb_str_eql` (`string.c:3773`) answers false for any non-String. Tried
     ahead of the `equals` arm: a Node `Buffer` carries an `equals` of its own,
     which raises for a non-buffer operand. */
  if (a instanceof Uint8Array) {
    if (b instanceof Uint8Array) {
      return a.length === b.length && a.every((byte, i) => byte === b[i]);
    }
    if (b instanceof rbCString) return equalOrEql(b, a, eql);
    if (eql || !rbObjRespondTo(b, "toStr")) return false;
    return equalOrEql(b, a, eql);
  }
  /* `rb_str_equal` (`vendor/ruby/v3.3.11/string.c:3742`): a non-String answering
     `to_str` is asked `other == self` in turn. */
  if (typeof a === "string" && typeof b !== "string") {
    if (!(b instanceof rbCString) && !rbObjRespondTo(b, "toStr")) return false;
    return equalOrEql(b, a, eql);
  }
  /* `rb_int_equal` (`vendor/ruby/v3.3.11/numeric.c:4634`) compares by value, and Ruby
     has one Integer for every magnitude. JS splits that seat across `number`
     and `bigint`, so `===` answers false for two seats of the same Ruby
     Integer. */
  if (typeof a === "bigint" || typeof b === "bigint") {
    if (typeof a === "number") return Number.isInteger(a) && BigInt(a) === b;
    if (typeof b === "number") return Number.isInteger(b) && a === BigInt(b);
  }
  if (a instanceof Number || b instanceof Number) {
    const x = a instanceof Number ? a.valueOf() : a;
    const y = b instanceof Number ? b.valueOf() : b;
    if (eql) {
      return (
        (a instanceof Number || (typeof x === "number" && !Number.isInteger(x))) &&
        (b instanceof Number || (typeof y === "number" && !Number.isInteger(y))) &&
        x === y
      );
    }
    return equalOrEql(x, y, eql);
  }
  if (!eql && (typeof a === "number" || typeof a === "bigint") && typeof b === "object") {
    return equalOrEql(b, a, eql);
  }
  /* Ruby's `Date#==` (`vendor/ruby/v3.3.11/ext/date/date_core.c:6902` `d_lite_equal`) is
     `<=>`-based (`vendor/ruby/v3.3.11/ext/date/date_core.c:6810` `d_lite_cmp`), so it
     answers `false` for an operand of another class instead of raising, and a
     Date equals a DateTime at the same instant. Temporal's own `equals` has
     neither half — it coerces its argument, so `PlainDate#equals` raises
     `TypeError: year is required` for an Instant — which is why this is tried
     before the `equals` arm below, mirroring `cmp`'s Temporal arm. */
  const tag = temporalTag(a);
  if (tag !== null) {
    if (temporalTag(b) === null) {
      if (kDateP(a) && kDateP(b)) return (b as { cmp(other: unknown): number | null }).cmp(a) === 0;
      return false;
    }
    const x = widenPlainDate(a);
    const y = widenPlainDate(b);
    if (temporalTag(x) !== temporalTag(y)) return false;
    return (
      (x as { constructor: { compare(l: unknown, r: unknown): number } }).constructor.compare(
        x,
        y,
      ) === 0
    );
  }
  /* `Kernel#eql?` is `rb_obj_equal` (`vendor/ruby/v3.3.11/object.c:4374`), identity, so
     a class's `==` answers only the `rb_equal` send; the `eql` arm below is the
     one an `eql?` send reaches. */
  if (!eql && typeof (a as { equals?: unknown }).equals === "function") {
    return (a as { equals(other: unknown): boolean }).equals(b);
  }
  /* `vendor/ruby/v3.3.11/object.c:147`. A class whose Ruby `==` is `alias :== :eql?`
     (Arel::Nodes::Casted, arel/nodes/casted.rb:33; Arel::Table) has only the
     `eql` half in TS, so that IS its `==`. Tried second on purpose: a class
     carrying both spellings (Duration, TimeWithZone) means the two by their
     Ruby names, and `equals` above is the `==` of the pair. */
  if (typeof (a as { eql?: unknown }).eql === "function") {
    return (a as { eql(other: unknown): boolean }).eql(b);
  }
  /* Ruby's `Array#==` (`vendor/ruby/v3.3.11/array.c:5120` `rb_ary_equal`) compares
     elementwise with `==`, and `Date#==` / `Time#==` compare by value — both
     are `rb_equal` sends of their own, and a JS `===` on either is reference
     equality. */
  if (Array.isArray(a)) {
    if (!eql && !Array.isArray(b)) {
      if (!rbObjRespondTo(b, "toAry")) return false;
      const result: unknown = rbEqual(b, a);
      /** @inventedArm if — PERMANENT */
      if (result instanceof Promise) {
        throw new TypeError("== answered a promise for #to_ary receiver: await its equals", {
          cause: new Thread(() => result),
        });
      }
      return result as boolean;
    }
    return (
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((element, i) => {
        const result: unknown = equalOrEql(element, b[i], eql);
        /** @inventedArm if — PERMANENT */
        if (result instanceof Promise) {
          throw new TypeError("== answered a promise for an Array element: await its equals", {
            cause: new Thread(() => result),
          });
        }
        return result as boolean;
      })
    );
  }
  /* boundary: a JS Date is one of the values a ported `==` is handed, and
     Ruby's `Date#==` / `Time#==` (`vendor/ruby/v3.3.11/time.c:3951` `time_cmp`)
     compare by value where JS `===` does not. */
  if (a instanceof RegExp) return rbRegEqual(a, b);
  if (a instanceof Date) return b instanceof Date && a.getTime() === b.getTime();
  /* `rb_hash_equal` (`vendor/ruby/v3.3.11/hash.c:3808`), which `hash_equal`
     (`hash.c:3746`) answers by size and then by `rb_equal` per key. A Ruby
     Hash has two JS seats — a plain object and a `Map` (ruby-compat's `Hash`,
     and `HashWithIndifferentAccess` under it) — and both stand for the same
     Ruby value, so the arm reads whichever the operand is. */
  if (isHash(a)) return rbHashEqual(a, b, eql);
  return false;
}

/** @perf 70ns — PERMANENT */
function _isOrdinary(a: object): boolean {
  const proto = Object.getPrototypeOf(a) as object | null;
  if (proto === null || temporalTag(a) !== null) return false;
  let ordinary = _ordinary.get(proto);
  if (ordinary === undefined) {
    ordinary =
      !(
        Array.isArray(a) ||
        a instanceof Set ||
        a instanceof Map ||
        a instanceof String ||
        a instanceof Number ||
        a instanceof Uint8Array ||
        a instanceof RegExp ||
        a instanceof Date
      ) && proto !== Object.prototype;
    _ordinary.set(proto, ordinary);
  }
  return ordinary;
}

/** @perf 70ns — PERMANENT */
const _ordinary = new WeakMap<object, boolean>();

/**
 * `hash_equal` (`vendor/ruby/v3.3.11/hash.c:3746`), the body of `Hash#==` and
 * `Hash#eql?` over both JS seats of a Ruby Hash.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbHashEqual(a: unknown, b: unknown, eql: boolean): boolean {
  if (!isHash(b)) {
    if (!rbObjRespondTo(b, "toHash")) return false;
    return equalOrEql(b, a, eql);
  }
  const entriesA = hashEntries(a)!;
  const entriesB = hashEntries(b)!;
  if (entriesA.length !== entriesB.length) return false;
  /* `eql_i` (`vendor/ruby/v3.3.11/hash.c:3714`) finds hash2's entry with
     `hash_stlike_lookup` (`hash.c:3719`), by
     the Hash's own key semantics — `hash` then `eql?`, never `==` — not by
     identity, so a separately allocated but `eql?` key (an Array key, say)
     still hits. The VALUES then compare with whichever send this call is
     (`eql_i`'s `data->eql ? rb_eql : rb_equal`, `hash.c:3724`). */
  return entriesA.every(([key, value]) => {
    const found = entriesB.find(([otherKey]) => rbEql(key, otherKey));
    if (found === undefined) return false;
    const result: unknown = equalOrEql(value, found[1], eql);
    /** @inventedArm if — PERMANENT */
    if (result instanceof Promise) {
      throw new TypeError("== answered a promise for a Hash value: await its equals", {
        cause: new Thread(() => result),
      });
    }
    return result as boolean;
  });
}

/**
 * The `RHASH` of `hash_equal` (`vendor/ruby/v3.3.11/hash.c:3746`) over both JS seats.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function hashEntries(value: unknown): [unknown, unknown][] | null {
  if (value instanceof Map) return [...value.entries()];
  if (isHash(value)) return Object.entries(value as Record<string, unknown>);
  return null;
}

/* `RB_TYPE_P(hash2, T_HASH)` (`vendor/ruby/v3.3.11/hash.c:3751`), which
   `hash_equal` asks of the other operand before it reads either table; a
   non-Hash operand answering `to_hash` is asked `hash2 == hash1` in turn
   (`hash.c:3752-3764`).
   A plain object {@link isModuleObject} recognises is a Module, whose `==` is
   `rb_obj_equal` (`vendor/ruby/v3.3.11/object.c:4374`), not a Hash. */
function isHash(value: unknown): boolean {
  return (
    value instanceof Map ||
    (typeof value === "object" &&
      value !== null &&
      [Object.prototype, null].includes(Object.getPrototypeOf(value)) &&
      !isModuleObject(value))
  );
}

/**
 * The `===` send (`rb_funcall(pattern, idEqq, 1, target)`, what
 * `check_match` issues for a `case`/`when`, `vendor/ruby/v3.3.11/vm_insnhelper.c:2445-2446`),
 * dispatched over the JS seats of the classes that define it: a receiver's own
 * `caseEquals` (Range's `range_eqq`, `vendor/ruby/v3.3.11/range.c:2644`), Regexp's
 * `rb_reg_eqq` (`vendor/ruby/v3.3.11/re.c:3676`, a non-String operand is `false`),
 * Set's `include?` alias, `Module#===` (`rb_mod_eqq`, `vendor/ruby/v3.3.11/object.c:1771`)
 * for a constructor, `Proc#===` (`proc_call`, `vendor/ruby/v3.3.11/proc.c:4302`) for
 * any other function, and `Kernel#===` (`case_equal`, `object.c:4372`), which
 * is `rb_equal`, for everything else.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — the `===` send is a C method dispatch
 *   (`vendor/ruby/v3.3.11/vm_insnhelper.c:2446`); JS has no `===` send at all, so one
 *   copy serves every ported `===`.
 */
export function rbEqq(pattern: unknown, target: unknown): boolean {
  if (pattern != null && typeof (pattern as { caseEquals?: unknown }).caseEquals === "function") {
    return (pattern as { caseEquals(other: unknown): boolean }).caseEquals(target);
  }
  if (pattern instanceof RegExp) {
    if (typeof target !== "string") return false;
    pattern.lastIndex = 0;
    return pattern.test(target);
  }
  if (pattern instanceof Set) return pattern.has(target);
  if (typeof pattern === "function") {
    if (!rbObjIsProc(pattern)) {
      return rbObjClass(target) === pattern || Object(target) instanceof pattern;
    }
    return rtest(pattern(target));
  }
  const result: unknown = rbEqual(pattern, target);
  /** @inventedArm if — PERMANENT */
  if (result instanceof Promise) {
    throw new TypeError("== answered a promise for the receiver of ===: await its equals", {
      cause: new Thread(() => result),
    });
  }
  return result as boolean;
}

/**
 * `k_date_p` (`vendor/ruby/v3.3.11/ext/date/date_core.c:1992`), `f_kind_of_p(x, cDate)`.
 * Read off `rbObjClass` rather than `rbObjIsKindOf`, whose module would close an
 * import cycle through include.ts.
 *
 * @internal
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function kDateP(x: unknown): boolean {
  const klass = rbObjClass(x);
  return klass === rbCDate || klass.prototype instanceof rbCDate;
}
