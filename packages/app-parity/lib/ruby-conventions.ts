export interface SkipGroup {
  reason: string;
  names: string[];
  tsMirrorIsDrift?: true;
}

export const PROTOCOL_DEFINITION_NAMES = [
  "inspect",
  "pretty_print",
  "dup",
  "initialize_copy",
  "initialize_dup",
  "encode_with",
  "init_with",
  "to_a",
  "to_h",
  "to_hash",
];

export const HOOK_DEFINITION_NAMES = [
  "method_missing",
  "respond_to_missing?",
  "respond_to?",
  "extended",
  "included",
  "inherited",
  "append_features",
  "prepend_features",
];

export const RUBY_SKIP_GROUPS: SkipGroup[] = [
  {
    reason:
      "PERMANENT: `Object#class` is JS's `constructor`, which every object answers, " +
      "and a class body cannot define a second member of that name.",
    names: ["class"],
  },
  {
    reason:
      "Ruby core object methods outside `PROTOCOL_DEFINITION_NAMES`: identity " +
      "(`object_id`, `equal?`), reflection (`instance_of?`, " +
      "`instance_variable_get` / `instance_variable_set` / `instance_variables`), " +
      "dispatch (`tap`, " +
      "`yield_self`), numeric coercion (`to_i`, `to_f`, `to_r`, `to_c`), and " +
      "`clone`.",
    names: [
      "clone",
      "object_id",
      "tap",
      "yield_self",
      "instance_of?",
      "equal?",
      "instance_variable_get",
      "instance_variable_set",
      "instance_variables",
      "to_i",
      "to_f",
      "to_r",
      "to_c",
    ],
  },
  {
    reason:
      "PERMANENT: dispatch by name and visibility reflection. trails has no runtime " +
      "visibility, so `send` / `public_send` dispatch alike and the `*_methods` / " +
      '`*_method_defined?` readers have no fact to report (docs/porting/visibility.md § "Method ' +
      'visibility is compile-time only"). A dispatch with a literal name is spelled ' +
      'as the direct member call (docs/porting/dispatch.md § "A dispatch by name is spelled directly").',
    names: [
      "send",
      "public_send",
      "public_method_defined?",
      "private_method_defined?",
      "protected_method_defined?",
      "public_methods",
      "private_methods",
      "protected_methods",
      "public_instance_methods",
      "public_instance_method",
    ],
  },
  {
    reason:
      "Scored per definition in `PROTOCOL_DEFINITION_ENROLLED_PACKAGES`, and " +
      "skipped elsewhere only until that package's burndown story enrolls it " +
      "(RFC 0156): these translate directly, so a Ruby file defining one " +
      "expects it in the mirroring TS file.",
    names: PROTOCOL_DEFINITION_NAMES,
  },
  {
    reason:
      "PERMANENT: not scored by name. JS spells `is_a?` as `instanceof`, customised by " +
      "`static [Symbol.hasInstance]` on the class tested AGAINST, so " +
      "`TimeWithZone#is_a?(Time)` ports as a hook on `Time`. A same-named `isA` is " +
      'judged against its Rails body per class (docs/porting/dispatch.md § "Ruby protocol methods ' +
      'with a different JS mechanism").',
    names: ["is_a?", "kind_of?"],
  },
  {
    reason:
      "Scored per definition in `HOOK_DEFINITION_ENROLLED_PACKAGES`, and skipped " +
      "elsewhere only until that package's story enrolls it. The JS mechanism is a " +
      "`Proxy` trap that asks `methodMissing` / `respondToMissing`, and " +
      "`respond_to?` is `rbObjRespondTo`, a function; `in` sees no name a " +
      '`respond_to_missing?` answers (docs/porting/dispatch.md § "Ruby protocol methods with a ' +
      'different JS mechanism", which lists every Rails definer).',
    names: ["method_missing", "respond_to_missing?", "respond_to?"],
  },
  {
    reason:
      "Ruby module lifecycle hooks, scored per definition in " +
      "`HOOK_DEFINITION_ENROLLED_PACKAGES`, and skipped elsewhere only until that " +
      "package's story enrolls it. `included`, `extended` and `inherited` port as the " +
      "symbol-keyed `[included]`, `[extended]` and `[inherited]` members " +
      "(docs/porting/modules.md); a string-named one is drift.",
    names: ["extended", "included", "inherited", "append_features", "prepend_features"],
    tsMirrorIsDrift: true,
  },
  {
    reason: "Ruby object hooks — no TypeScript equivalent.",
    names: ["singleton_method_added"],
    tsMirrorIsDrift: true,
  },
  {
    reason:
      "Ruby constant-resolution hook — the VM calls it when a constant name " +
      "misses. JS resolves nothing at runtime by name, so there is no slot " +
      "for it.",
    names: ["const_missing"],
    tsMirrorIsDrift: true,
  },
];
