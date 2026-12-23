/**
 * ruby-compat helpers that stand in for an API the JS platform did not have
 * when the helper was written. `native-api-watch.test.ts` resolves each
 * `native` path against the TypeScript lib the repo compiles with and against
 * the running Node, and reds once one is available on both and the row has no
 * `acknowledged` story: the helper is then re-checked, and the native form is
 * either credited and swept, or recorded as `@nativeForm none` because its
 * semantics differ.
 *
 * `Iterator.prototype.flatMap`, `Set.prototype.difference`,
 * `Promise.withResolvers` and `Array.fromAsync` are not rows: no ruby-compat
 * export stands in for them.
 */
export interface NativeApiWatch {
  /** The ruby-compat export. */
  helper: string;
  /** A dotted path from `globalThis`, `prototype` included for an instance member. */
  native: string;
  /** The story that re-checked the helper once `native` became available. */
  acknowledged?: string;
}

export const NATIVE_API_WATCH: readonly NativeApiWatch[] = [
  {
    helper: "regexpEscape",
    native: "RegExp.escape",
    acknowledged: "regexp-escape-receipt-and-string-use-sites",
  },
  { helper: "groupBy", native: "Map.groupBy" },
  { helper: "groupBy", native: "Object.groupBy" },
  { helper: "sortBy", native: "Array.prototype.toSorted" },
  { helper: "union", native: "Set.prototype.union" },
  { helper: "map", native: "Iterator.prototype.map" },
  { helper: "findAll", native: "Iterator.prototype.filter" },
  { helper: "take", native: "Iterator.prototype.take" },
  { helper: "drop", native: "Iterator.prototype.drop" },
  { helper: "sum", native: "Math.sumPrecise" },
  {
    helper: "Base64",
    native: "Uint8Array.fromBase64",
    acknowledged: "unpack1-hex-fast-path",
  },
  {
    helper: "Base64",
    native: "Uint8Array.prototype.toBase64",
    acknowledged: "unpack1-hex-fast-path",
  },
];
