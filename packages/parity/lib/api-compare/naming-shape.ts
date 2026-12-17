/**
 * RFC 0208 § "The `shape` label": the naming shape of every extracted TS
 * declaration, worked out from its name, modifiers and tags and the Ruby
 * members `rails-api.json` pairs with its file and class. Read by the
 * `parity:api:naming-shape` gate (story `naming-shape-merge-base-gate`).
 */
import type { ApiManifest, ClassInfo, NameShape } from "@blazetrails/parity/types";
import { rubyFileToTs, rubyMethodToTs, snakeToCamel } from "@blazetrails/parity/conventions";
import { nameMatches } from "./compare.js";

/** The Rails side a TS declaration is labelled against. */
export interface RubyPairing {
  /** Ruby member name → private on every entity that defines it. */
  methods: ReadonlyMap<string, boolean>;
  /** `@ivar` names, without `@`, the paired Ruby class sets. */
  ivars: ReadonlySet<string>;
  /** `@ivar` names, without `@`, the paired Ruby class object sets (`classIvars`). */
  classIvars?: ReadonlySet<string>;
  /** `@ivar` / `@@cvar` names a paired Ruby module sets on itself, read by its object's members. */
  moduleIvars?: ReadonlySet<string>;
  /** Every Ruby `foo?` in the package, so a `fooQ` on a mis-paired host is still caught. */
  predicates?: ReadonlySet<string>;
  /** Every `_`-leading `class_attribute` in the package (`:_queue_adapter`), for a bodyless member typing its host in another file. */
  underscores?: ReadonlySet<string>;
  /**
   * `_`-leading Symbols the paired Ruby bodies read off an options hash
   * (`option_keys`) or pass to a call on `options` / `opts`
   * (`options.except(:_uses_legacy_reference_index_name, …)`,
   * `connection_adapters/abstract/schema_definitions.rb:595`).
   * Only a bodiless declaration, an options-interface key, pairs with one.
   */
  optionKeys?: ReadonlySet<string>;
}

export interface ShapeInput {
  name: string;
  isStatic?: boolean;
  noRailsEquivalent?: string;
  attributeReader?: boolean;
  /** A property or method signature with no body: an interface member or a `declare`. */
  bodyless?: boolean;
}

/**
 * JS protocol members (docs/porting/naming-shape.md § "A `?` or `_` in a name", rule 5). `then`
 * is ratified as a class and is not one (ruled 2026-10-26).
 */
const JS_PROTOCOL_NAMES = new Set(["valueOf", "toJSON"]);

function pairsWith(rubyName: string, tsName: string): boolean {
  return rubyMethodToTs(rubyName)?.includes(tsName) === true;
}

const COUNTERPART_SHAPES: ReadonlySet<NameShape> = new Set([
  "rails-underscore",
  "ivar",
  "private-helper",
]);

/**
 * First-match precedence, in the RFC's table order. A receipt on a name that
 * pairs with a Ruby counterpart is `receipted-counterpart`: the receipt claims
 * no Rails equivalent where one exists (operator ruling, 2026-12-01).
 */
export function nameShape(decl: ShapeInput, ruby: RubyPairing): NameShape {
  if (decl.noRailsEquivalent === undefined) return unreceiptedShape(decl, ruby);
  const paired = unreceiptedShape(decl, ruby);
  return COUNTERPART_SHAPES.has(paired) ? "receipted-counterpart" : "receipted";
}

function unreceiptedShape(decl: ShapeInput, ruby: RubyPairing): NameShape {
  const { name } = decl;
  const leading = name.startsWith("_");
  if (leading) {
    if (
      (ruby.methods.has("run_callbacks") || ruby.methods.has("define_model_callbacks")) &&
      /^_run[A-Z][A-Za-z]*Callbacks$/.test(name)
    ) {
      return "rails-underscore";
    }
    for (const rubyName of ruby.methods.keys()) {
      if (rubyName.startsWith("_") && pairsWith(rubyName, name)) return "rails-underscore";
    }
    if (decl.bodyless === true) {
      for (const rubyName of [...(ruby.optionKeys ?? []), ...(ruby.underscores ?? [])]) {
        if (pairsWith(rubyName, name)) return "rails-underscore";
      }
    }
    const ivars =
      decl.isStatic === true
        ? [...ruby.ivars, ...(ruby.classIvars ?? [])]
        : [...ruby.ivars, ...(ruby.moduleIvars ?? [])];
    for (const ivar of ivars) {
      const field = `_${snakeToCamel(ivar.replace(/^_/, ""))}`;
      if (field === name) return "ivar";
      if (ivar.startsWith("_") && ruby.methods.has(ivar) && `_${field}` === name) return "ivar";
    }
    for (const [rubyName, isPrivate] of ruby.methods) {
      if (isPrivate && !rubyName.startsWith("_") && pairsWith(rubyName, name)) {
        return "private-helper";
      }
    }
  }
  if (name.endsWith("Q")) {
    for (const rubyName of [...ruby.methods.keys(), ...(ruby.predicates ?? [])]) {
      if (rubyName.endsWith("?") && `${snakeToCamel(rubyName.slice(0, -1))}Q` === name) {
        return "q-suffix";
      }
    }
  }
  if (name.endsWith("?")) return "quoted-predicate";
  if (
    (JS_PROTOCOL_NAMES.has(name) ||
      (decl.isStatic === true && name === "call") ||
      name.startsWith("[Symbol.")) &&
    ![...ruby.methods.keys()].some((rubyName) => pairsWith(rubyName, name))
  ) {
    return "js-protocol";
  }
  if (leading) return "invented";
  if (decl.attributeReader === true) return "plain";
  const core = name.replace(/^_+|_+$/g, "");
  if (
    /[A-Za-z0-9]_[A-Za-z0-9]/.test(core) &&
    !/^[A-Z0-9_]+$/.test(core) &&
    !(decl.isStatic === true && /^[A-Z]/.test(core))
  ) {
    return "snake";
  }
  return "plain";
}

const EMPTY_PAIRING: RubyPairing = { methods: new Map(), ivars: new Set() };

interface VendoredRubyEntity {
  /** Ruby method name → private on the entity. */
  methods?: Record<string, boolean>;
  ivars?: readonly string[];
  /** `_`-leading keys of a Hash the entity's methods answer. */
  hashKeys?: readonly string[];
  /** Where the names are defined, relative to `vendor/ruby/v3.3.11/`. */
  site: string;
}

/**
 * `rails-api.json` has no `ruby-compat` package, so a ruby-compat file pairs
 * with the vendored Ruby stdlib / MRI entity it ports through this table,
 * keyed by its src-relative TS file. A C extension's hidden ivars are the IDs
 * its `rb_ivar_set` / `rb_attr_get` calls name.
 */
export const VENDORED_RUBY_PAIRINGS: Readonly<Record<string, VendoredRubyEntity>> = {
  "big-decimal.ts": {
    methods: { _dump: false, _load: false },
    site: "ext/bigdecimal/bigdecimal.c:781,805",
  },
  "delegate.ts": {
    methods: { __getobj__: false, __setobj__: false },
    site: "lib/delegate.rb:190-200",
  },
  "invalid-byte-sequence-error.ts": {
    ivars: [
      "error_bytes",
      "readagain_bytes",
      "incomplete_input",
      "source_encoding",
      "destination_encoding",
    ],
    site: "transcode.c:2140-2204",
  },
  "repl-adapter.ts": { ivars: ["description"], site: "lib/irb/helper_method/base.rb:10" },
  "secure-random.ts": { methods: { choose: true }, site: "lib/random/formatter.rb:314" },
  "set.ts": { ivars: ["hash"], site: "lib/set.rb:243" },
};

/**
 * A gem C extension's names, keyed `<package>/<src-relative TS file>`, which
 * `rails-api.json` (Ruby source only) does not record: the IDs its
 * `rb_ivar_set` calls name, the methods its `rb_define_*method` calls define,
 * and the keys its `set_hash` calls write. `site` is relative to `vendor/`.
 */
export const EXTENSION_IVARS: Readonly<Record<string, VendoredRubyEntity>> = {
  "pg/connection.ts": { ivars: ["iopts_for_reset"], site: "pg/v1.6.3/ext/pg_connection.c:269" },
  "date/date.ts": {
    methods: {
      _strptime: false,
      _parse: false,
      _iso8601: false,
      _rfc3339: false,
      _xmlschema: false,
      _rfc2822: false,
      _rfc822: false,
      _httpdate: false,
      _jisx0301: false,
    },
    hashKeys: ["_comp", "_bc", "_fail", "_cent", "_merid"],
    site: "date/v3.5.1/ext/date/date_core.c:9695-9711",
  },
};

function vendoredPairing(entity: VendoredRubyEntity): RubyPairing {
  return {
    methods: new Map(Object.entries(entity.methods ?? {})),
    ivars: new Set(entity.ivars ?? []),
  };
}

/** Ruby constant lookup of `name` from inside `fqn`'s lexical nesting. */
function resolveConst(
  entities: ReadonlyMap<string, ClassInfo>,
  fqn: string,
  name: string,
): string | undefined {
  const nesting = fqn.split("::");
  for (let i = nesting.length; i >= 0; i--) {
    const candidate = [...nesting.slice(0, i), name].join("::");
    if (entities.has(candidate)) return candidate;
  }
  return undefined;
}

/**
 * `fqn` and every superclass, included / prepended / extended module and concern
 * `ClassMethods` module in its package. A class-side ivar is recorded on
 * `ClassMethods` only (`extract-ruby-api.rb`), which is where `ModelSchema`'s
 * `@table_name` lives.
 */
function ancestors(entities: ReadonlyMap<string, ClassInfo>, fqn: string): ClassInfo[] {
  const seen = new Set<string>();
  const walk = (at: string): void => {
    if (seen.has(at)) return;
    const info = entities.get(at);
    if (info === undefined) return;
    seen.add(at);
    walk(`${at}::ClassMethods`);
    for (const name of [
      ...(info.prepends ?? []),
      ...info.includes,
      ...info.extends,
      info.superclass ?? null,
    ]) {
      if (name === null) continue;
      const resolved = resolveConst(entities, at, name.replace(/^::/, ""));
      if (resolved !== undefined) walk(resolved);
    }
  };
  walk(fqn);
  return [...seen].map((f) => entities.get(f)!);
}

/**
 * The Ruby classes and modules that include, prepend or extend `fqn`,
 * directly or through a module that does: the hosts whose `this` a `…Host`
 * interface types.
 */
function hostClasses(
  entities: ReadonlyMap<string, ClassInfo>,
  includers: ReadonlyMap<string, readonly string[]>,
  fqn: string,
  rubyClasses: ReadonlySet<string>,
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const walk = (at: string): void => {
    for (const by of includers.get(at) ?? []) {
      if (seen.has(by)) continue;
      seen.add(by);
      out.push(by);
      if (!rubyClasses.has(by)) walk(by);
    }
  };
  const concern = fqn.replace(/::ClassMethods$/, "");
  if (concern !== fqn) out.push(concern);
  walk(concern);
  return out.filter((f) => entities.has(f));
}

function underscoreSymbols(info: ClassInfo): string[] {
  return [...info.instanceMethods, ...info.classMethods]
    .flatMap((m) => [
      ...(m.option_keys ?? []),
      ...(m.callArgs ?? [])
        .filter((c) => c.recv === "id:options" || c.recv === "id:opts")
        .flatMap((c) => c.args.filter((arg) => arg.startsWith("sym:")).map((arg) => arg.slice(4))),
    ])
    .filter((name) => name.startsWith("_"));
}

function addMethods(into: Map<string, boolean>, info: ClassInfo): void {
  for (const m of [...info.instanceMethods, ...info.classMethods]) {
    const isPrivate = m.internal === true;
    into.set(m.name, (into.get(m.name) ?? true) && isPrivate);
  }
}

/**
 * Stamps `shape` on every class, module and file-function member of `ts`. A TS
 * class pairs with the Ruby entities of its mapped file whose short name
 * matches it, else (a `…Host` interface, a file function) with every entity
 * of that file, and with their ancestors. A `…Host` interface also pairs with
 * the Ruby classes that include those entities and their ancestors, since the
 * members it types are its host class's. Its ivars come from those entities
 * only, as Ruby sets them per class. A host interface (docs/porting/modules.md, "Module
 * mixins": the `…Host` type a mixin's `this` carries) also pairs with the
 * class-level ivars its own file's modules set on their includer
 * (`base.instance_eval { @timezones = [] }`,
 * `tzinfo/format1/timezone_index_definition.rb:18-22`), and with no other
 * entity's. A class also pairs with the ivar each of its `attr_reader`s reads,
 * and with an ivar its subclasses or their mixins set when an `attr_reader`
 * of that name sits in the hierarchy, which is how Ruby reads it from the base (`pagy/43.8.9/gem/lib/pagy.rb:42`, set in
 * `classes/offset/offset.rb`).
 */
export function labelNamingShapes(ts: ApiManifest, ruby: ApiManifest): void {
  const everyEntity = new Map<string, ClassInfo>();
  const everyClass = new Set<string>();
  for (const rubyPkg of Object.values(ruby.packages)) {
    for (const fqn of Object.keys(rubyPkg.classes)) everyClass.add(fqn);
    for (const [fqn, info] of [
      ...Object.entries(rubyPkg.modules),
      ...Object.entries(rubyPkg.classes),
    ]) {
      if (!everyEntity.has(fqn)) everyEntity.set(fqn, info);
    }
  }
  for (const [pkg, tsPkg] of Object.entries(ts.packages)) {
    const rubyPkg = ruby.packages[pkg];
    const own = new Map<string, ClassInfo>(
      rubyPkg === undefined
        ? []
        : [...Object.entries(rubyPkg.modules), ...Object.entries(rubyPkg.classes)],
    );
    const entities = new Map([...everyEntity, ...own]);
    const predicates = new Set<string>();
    const underscores = new Set<string>();
    for (const info of own.values()) {
      for (const m of [...info.instanceMethods, ...info.classMethods]) {
        if (m.name.endsWith("?")) predicates.add(m.name);
        if (m.name.startsWith("_") && m.notes === "class_attribute") underscores.add(m.name);
      }
    }
    const rubyClasses = everyClass;
    const includers = new Map<string, string[]>();
    for (const [fqn, info] of entities) {
      for (const name of [...(info.prepends ?? []), ...info.includes, ...info.extends]) {
        const resolved = resolveConst(entities, fqn, name.replace(/^::/, ""));
        if (resolved === undefined) continue;
        const list = includers.get(resolved) ?? [];
        list.push(fqn);
        includers.set(resolved, list);
      }
    }
    const subclasses = new Map<string, string[]>();
    for (const [fqn, info] of entities) {
      if (info.superclass == null) continue;
      const resolved = resolveConst(entities, fqn, info.superclass.replace(/^::/, ""));
      if (resolved === undefined) continue;
      const list = subclasses.get(resolved) ?? [];
      list.push(fqn);
      subclasses.set(resolved, list);
    }
    const descendants = (fqn: string): string[] => {
      const out: string[] = [];
      const walk = (at: string): void => {
        for (const sub of subclasses.get(at) ?? []) {
          if (out.includes(sub)) continue;
          out.push(sub);
          walk(sub);
        }
      };
      walk(fqn);
      return out;
    };
    const byTsFile = new Map<string, string[]>();
    for (const [fqn, info] of own) {
      const files = new Set(
        [info.file, ...[...info.instanceMethods, ...info.classMethods].map((m) => m.file)].filter(
          (f): f is string => f !== undefined,
        ),
      );
      for (const file of files) {
        const tsFile = rubyFileToTs(file, pkg);
        const list = byTsFile.get(tsFile) ?? [];
        list.push(fqn);
        byTsFile.set(tsFile, list);
      }
    }
    const pairingFor = (file: string | undefined, tsName: string | null): RubyPairing => {
      const fqns = file === undefined ? undefined : byTsFile.get(file);
      if (fqns === undefined) {
        const vendored =
          pkg === "ruby-compat" && file !== undefined ? VENDORED_RUBY_PAIRINGS[file] : undefined;
        return {
          ...(vendored ? vendoredPairing(vendored) : EMPTY_PAIRING),
          predicates,
          underscores,
        };
      }
      const matching =
        tsName === null ? [] : fqns.filter((fqn) => nameMatches(fqn.split("::").pop()!, tsName));
      const roots =
        matching.length > 0
          ? matching
          : tsName === null
            ? fqns
            : [
                ...fqns,
                ...fqns.flatMap((fqn) => hostClasses(entities, includers, fqn, rubyClasses)),
              ];
      const includerIvars =
        matching.length === 0 && tsName?.endsWith("Host") === true
          ? fqns.flatMap((fqn) => entities.get(fqn)?.classIvars ?? [])
          : [];
      const paired = [...new Set(roots.flatMap((fqn) => ancestors(entities, fqn)))];
      const extension = file === undefined ? undefined : EXTENSION_IVARS[`${pkg}/${file}`];
      const methods = new Map<string, boolean>(Object.entries(extension?.methods ?? {}));
      for (const info of paired) addMethods(methods, info);
      const hosts = [
        ...roots,
        ...roots.flatMap((fqn) => hostClasses(entities, includers, fqn, rubyClasses)),
      ];
      const withHosts = [
        ...new Set([
          ...paired,
          ...hosts.slice(roots.length).flatMap((fqn) => ancestors(entities, fqn)),
        ]),
      ];
      const below = hosts.flatMap(descendants).flatMap((fqn) => ancestors(entities, fqn));
      const hierarchy = [...new Set([...withHosts, ...below])];
      const readers = new Set(
        hierarchy.flatMap((info) =>
          info.instanceMethods.filter((m) => m.reader === true).map((m) => m.name),
        ),
      );
      const descendantIvars = below
        .flatMap((info) => info.ivars ?? [])
        .filter((ivar) => readers.has(ivar));
      return {
        methods,
        ivars: new Set([
          ...withHosts.flatMap((info) => info.ivars ?? []),
          ...paired.flatMap((info) =>
            info.instanceMethods.filter((m) => m.reader === true).map((m) => m.name),
          ),
          ...descendantIvars,
          ...includerIvars,
          ...(extension?.ivars ?? []),
        ]),
        classIvars: new Set(withHosts.flatMap((info) => info.classIvars ?? [])),
        moduleIvars: new Set(
          roots
            .filter((fqn) => !rubyClasses.has(fqn))
            .flatMap((fqn) => entities.get(fqn)?.moduleIvars ?? []),
        ),
        predicates,
        underscores,
        optionKeys: new Set([...paired.flatMap(underscoreSymbols), ...(extension?.hashKeys ?? [])]),
      };
    };
    const pairings = new Map<string, RubyPairing>();
    const memoPairing = (file: string | undefined, tsName: string | null): RubyPairing => {
      const key = `${file}\0${tsName}`;
      let pairing = pairings.get(key);
      if (pairing === undefined) pairings.set(key, (pairing = pairingFor(file, tsName)));
      return pairing;
    };
    for (const [key, cls] of [...Object.entries(tsPkg.classes), ...Object.entries(tsPkg.modules)]) {
      const tsName = key.split(/::|:/).pop()!;
      for (const m of [...cls.instanceMethods, ...cls.classMethods]) {
        m.shape = nameShape(m, memoPairing(m.file ?? cls.file, tsName));
      }
    }
    for (const [file, fns] of Object.entries(tsPkg.fileFunctions ?? {})) {
      const pairing = memoPairing(file, null);
      for (const m of fns) m.shape = nameShape(m, pairing);
    }
  }
}
