import { LEVELS, disabledFor, isPathMatch, levelOf, type Level } from "./levels.js";
import type { GemOwner, GemOwners } from "./deps.js";
import type { App } from "./load-config.js";
import { isChained, isFactory, rspecMethod } from "./rspec-methods.js";
import { NAMES_SHOWN, SITES_SHOWN, listed } from "./report.js";
import { UNINFLECTED, type Inflector } from "./schema.js";

export type RailsMethod = [at: string, status: "ported" | "unported" | "skipped"];

export interface RailsEntity {
  superclass?: string;
  includes: string[];
  extends: string[];
  instance: Record<string, RailsMethod>;
  class: Record<string, RailsMethod>;
  included: Record<string, RailsMethod>;
}

export interface GemEntity {
  superclass?: string;
  includes: string[];
  extends: string[];
  instance: string[];
  class: string[];
  included: string[];
  scopes: string[];
}

export interface RailsManifest {
  version: string;
  entities: Record<string, RailsEntity>;
  gems?: Record<string, GemScore>;
  gemEntities?: Record<string, Record<string, GemEntity>>;
}

export interface GemScore {
  total: number;
  missing: number;
  excluded: { file: string; reason: string }[];
}

const LISTS = [
  ...(["includes", "extends", "instance", "class", "scopes"] as const),
  ...(["attributes", "enums", "identifiers"] as const),
];

type Association = { macro: string; dynamic: boolean } & {
  [K in "class_name" | "through" | "source" | "source_type"]?: string;
};

type AppEntity = {
  module: boolean;
  superclass: string | null;
  table?: string;
  associations: Record<string, Association>;
  lines: Record<string, number>;
} & Record<(typeof LISTS)[number], string[]>;

type Receiver = ({ const: string } | { call: number } | { code: string; literal?: true }) & {
  label?: string;
};

interface Call {
  name: string;
  line: number;
  owner: string;
  side: "instance" | "class" | "block";
  receiver: Receiver | null;
  core: boolean;
  bare: boolean;
  on: string[];
  within?: string;
}

type Return = Pick<Call, "owner" | "name"> & { side: Side; receiver: Receiver };

export interface CallFile {
  entities: Record<string, AppEntity>;
  calls: Call[];
  returns: Return[];
  globals?: string[];
  lets?: string[];
  specTypes?: (string | null)[];
  constants: { name: string; line: number; owner: string }[];
}

export interface Inflections {
  acronyms: readonly string[];
  inflector: Inflector;
}

export interface Names extends Inflections {
  columns: Readonly<Record<string, ReadonlySet<string>>>;
  unread?: readonly string[];
  routes: readonly string[];
  deviseScopes?: readonly string[];
  gemOf?: GemOwners;
  gems?: ReadonlySet<string>;
}

export interface Use {
  name: string;
  at?: string;
  count: number;
  sites: string[];
}

const KINDS = [
  ...(["unported", "skipped", "unresolved", "undefined"] as const),
  ...(["coveredGems", "unportedGems"] as const),
] as const;

export type LevelUses = { calls: number } & { [K in (typeof KINDS)[number]]: Use[] };

export interface Readiness {
  rails: string;
  unread?: readonly string[];
  levels: { [L in Level]?: LevelUses };
}

export interface Dependency {
  file: string;
  link?: { macro: string; name: string; through?: string };
}

type Side = "instance" | "class";
type Type = { name: string; side: Side; model?: string };
type Found = {
  api?: string;
  method?: RailsMethod;
  gem?: string;
  isScope?: boolean;
  association?: Association;
  returns?: () => Type | null;
};
type Received = { type: Type | null; label: string };
type Resolved = Received & { found: Found | null; returned: Type | null; chain: string };

type GemMethods = Omit<GemEntity, "instance" | "class" | "included" | "scopes"> &
  Record<"instance" | "class" | "included" | "scopes", Record<string, string>>;

const RSPEC = "RSpec::Matchers";
const MACHINE_KEYS =
  /^(before|after)(_commit|_transaction|_success)?$|^(ensure|error|guard|on_transition|success)$/;
const DSLS: Readonly<Record<string, readonly string[]>> = {
  aasm: ["AASM::Base", "AASM::Core::Event", "AASM::Core::Transition"],
};

const RELATION = "ActiveRecord::Relation";
const COLLECTION = "ActiveRecord::Associations::CollectionProxy";
const LOGGER = "ActiveSupport::BroadcastLogger";
const ENV = "ActiveSupport::EnvironmentInquirer";
const URL_FOR = "ActionDispatch::Routing::UrlFor";
const VIEW = "ActionView::Base";
const RAKE = "Rake::DSL";
const DEVISE_HELPERS = "Devise::Controllers::Helpers";

const RETURNS: Readonly<Record<string, string>> = {
  params: "ActionController::Parameters",
  request: "ActionDispatch::Request",
  response: "ActionDispatch::Response",
  cookies: "ActionDispatch::Cookies::CookieJar",
  flash: "ActionDispatch::Flash::FlashHash",
  session: "ActionDispatch::Request::Session",
  "ActionCable.server": "ActionCable::Server::Base",
  "Rails.application": "Rails::Application",
  "Rails.logger": LOGGER,
  "Rails.env": ENV,
  "Rails.root": "Pathname",
  "Rails.cache": "ActiveSupport::Cache::Store",
  "Rails::Application#config": "Rails::Application::Configuration",
  "Rails::Engine#routes": "ActionDispatch::Routing::RouteSet",
  "ActionDispatch::Routing::RouteSet#url_helpers": URL_FOR,
  "ActiveModel::Validations#errors": "ActiveModel::Errors",
};
const ATTACHMENT = "ActiveStorage::Attachment";
const DELEGATES_MISSING: Readonly<Record<string, Omit<Type, "side">>> = {
  "ActiveStorage::Attached::One": { name: ATTACHMENT },
  "ActiveStorage::Attached::Many": { name: COLLECTION, model: ATTACHMENT },
  [ATTACHMENT]: { name: "ActiveStorage::Blob" },
};
const PATHNAME_RETURNS = /^([+/]|join|dirname|parent|expand_path|realpath|cleanpath|sub(_ext)?)$/;
const LOG_CALL = /^(debug|info|warn|error|fatal|unknown|add|log|<<|formatter=?|tagged)$/;
const RAKE_CALLS = new Set(
  (
    "task multitask file file_create directory namespace rule desc import sh ruby safe_ln split_all verbose nowrite " +
    "when_writing rake_output_message cd chdir chmod chmod_R chown chown_R cmp compare_file compare_stream copy " +
    "copy_entry copy_file copy_stream cp cp_lr cp_r getwd identical? install link link_entry ln ln_s ln_sf ln_sr " +
    "makedirs mkdir mkdir_p mkpath move mv pwd remove remove_dir remove_entry remove_entry_secure remove_file " +
    "rm rm_f rm_r rm_rf rmdir rmtree safe_unlink symlink touch uptodate?"
  ).split(" "),
);
const RECORD_RETURNS =
  /^(new|build|create(_or_find_by)?|sole|find(_sole)?(_by)?|(find|first)_or_(create|initialize)(_by)?|take|first|second|third|fourth|fifth|forty_two|(third_to_|second_to_)?last)!?$/;
const RELATION_RETURNS = /^(all|unscoped|load|load_async|reload)$/;

const TEST_DIR = /^(?:.*\bengines\/[^/]+\/)?(?:(?!(?:app|lib)\/)[^/]+\/)*?(?:test|spec)\//;

const SPEC_HOSTS: readonly (readonly [type: string, directories: RegExp, host: string])[] = [
  ["request", /spec\/(requests|integration|api)\//, "ActionDispatch::IntegrationTest"],
  ["controller", /spec\/controllers\//, "ActionController::TestCase"],
  ["mailer", /spec\/mailers\//, "ActionMailer::TestCase"],
  ["job", /spec\/jobs\//, "ActiveJob::TestCase"],
  ["channel", /spec\/channels\//, "ActionCable::Channel::TestCase"],
  ["helper", /spec\/helpers\//, "ActionView::TestCase"],
  ["view", /spec\/views\//, "ActionView::TestCase"],
  ["system", /spec\/system\//, "ActionDispatch::SystemTestCase"],
];

const HOSTS: readonly (readonly [glob: string, ...hosts: string[]])[] = [
  ["*.rake", RAKE],
  ["app/controllers/**", "ApplicationController", "ActionController::Base"],
  ["app/models/**", "ApplicationRecord", "ActiveRecord::Base"],
  ["app/jobs/**", "ApplicationJob", "ActiveJob::Base"],
  ["app/mailers/**", "ApplicationMailer", "ActionMailer::Base"],
  ["app/channels/**", "ApplicationCable::Channel", "ActionCable::Channel::Base"],
  ["app/{views,helpers}/**", VIEW],
  ["config/{routes.rb,routes/**}", "ActionDispatch::Routing::Mapper", URL_FOR],
  ["config/{environments,initializers}/**", "Rails::Application"],
];

const ATTRIBUTE_METHOD =
  /^(?:saved_change_to_|will_save_change_to_|restore_|clear_)?(\w+?)(?:_(?:before_type_cast|for_database|came_from_user|changed|change|will_change|was|previously_changed|previously_was|previous_change|before_last_save|change_to_be_saved|in_database))?[=?!]?$/;

const attributesOf = (name: string): string[] => [
  name.replace(/[=?]$/, ""),
  ATTRIBUTE_METHOD.exec(name)?.[1] ?? "",
];

function own<T>(table: Readonly<Record<string, T>> | undefined, key: string): T | undefined {
  return table && Object.hasOwn(table, key) ? table[key] : undefined;
}

function camelize(term: string, acronyms: readonly string[]): string {
  return term.replace(/_([A-Za-z\d]*)|^[a-z\d]*/g, (match, tail?: string) => {
    const word = tail ?? match;
    const acronym = acronyms.find((a) => a.toLowerCase() === word);
    return acronym ?? word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
  });
}

export function underscore(constant: string, acronyms: readonly string[] = []): string {
  const acronymRegex = acronyms.join("|") || "(?=a)b";
  const acronymsUnderscoreRegex = new RegExp(
    `(?:(?<=([A-Za-z\\d]))|\\b)(${acronymRegex})(?=\\b|[^a-z])`,
    "g",
  );
  return constant
    .replaceAll("::", "/")
    .replace(acronymsUnderscoreRegex, (_, before: string | undefined, acronym: string) => {
      return `${before === undefined ? "" : "_"}${acronym.toLowerCase()}`;
    })
    .replace(/(?<=[A-Z])(?=[A-Z][a-z])|(?<=[a-z\d])(?=[A-Z])/g, "_")
    .replaceAll("/", "_")
    .toLowerCase();
}

const isRelation = (type: Type): boolean => type.name === RELATION || type.name === COLLECTION;
const nativeOf = (type: Type): string =>
  isRelation(type) ? "Array" : type.name === ENV ? "String" : type.name;

const globalScope = (file: string): string => (file.endsWith(".rake") ? ".rake" : file);

export class Resolver {
  readonly #app: Record<string, AppEntity> = {};
  readonly #helpers: string[] = [];
  readonly #files: Record<string, string> = {};
  readonly #includers: Record<string, string[]> = {};
  readonly #identifiers = new Set<string>();
  readonly #routes = new Set<string>();
  readonly #globals = new Set<string>();
  readonly #specTypes = new Map<string, readonly (string | null)[]>();
  readonly #returns: Record<string, [file: string, Return]> = {};
  readonly #resolved = new Map<string, Resolved>();
  readonly #constants = new Map<string, string | undefined>();
  readonly #found = new Map<string, Found | null>();
  readonly #models: Record<string, string[]> = {};
  readonly #columnsOf = new Map<string, ReadonlySet<string> | undefined>();
  readonly #hostsOf = new Map<string, string[]>();
  readonly #gems: Record<string, GemMethods> = {};

  constructor(
    private readonly rails: RailsManifest["entities"],
    private readonly calls: Readonly<Record<string, CallFile>>,
    private readonly names: Names = {
      columns: {},
      routes: [],
      acronyms: [],
      inflector: UNINFLECTED,
    },
    gemEntities: RailsManifest["gemEntities"] = {},
  ) {
    for (const [gem, entities] of Object.entries(gemEntities)) {
      if (names.gems?.has(gem)) this.#addGem(gem, entities);
    }
    const { singularize } = names.inflector;
    if (own(this.#gems, DEVISE_HELPERS)) this.#addDeviseHelpers(names);
    for (const [file, { entities, returns, globals = [], ...spec }] of Object.entries(calls)) {
      const named = this.#isSpec(file) ? [...globals, ...(spec.lets ?? [])] : globals;
      this.#specTypes.set(file, spec.specTypes ?? []);
      for (const name of named) this.#globals.add(`${globalScope(file)} ${name}`);
      if (/(^|\/)app\/helpers\//.test(file)) this.#helpers.push(...Object.keys(entities));
      for (const [name, entity] of Object.entries(entities)) {
        if (!own(this.#files, name)) (this.#models[(this.#files[name] = file)] ??= []).push(name);
        const empty = Object.fromEntries(LISTS.map((key) => [key, []]));
        const known = (this.#app[name] ??= { ...entity, ...empty, associations: {} });
        known.superclass ??= entity.superclass;
        known.table ??= entity.table;
        for (const key of LISTS) known[key].push(...entity[key]);
        for (const id of entity.identifiers) this.#identifiers.add(id);
        Object.assign(known.associations, entity.associations);
      }
      for (const found of returns) {
        this.#returns[`${found.owner} ${found.side} ${found.name}`] ??= [file, found];
      }
    }
    for (const route of names.routes) {
      if (names.inflector === UNINFLECTED && /\W/.test(route)) continue;
      const singular = route.replace(/<(\w+)>/g, (_, word: string) => singularize(word));
      const name = singular.replace(/\[(\w+)\]/g, (_, word: string) =>
        singularize(word) === word ? `${word}_index` : word,
      );
      this.#routes.add(`${name}_path`).add(`${name}_url`);
    }
    for (const [name, { includes }] of Object.entries(this.#app)) {
      for (const module of includes.flatMap((mixin) => this.constant(mixin, name) ?? [])) {
        (this.#includers[module] ??= []).push(name);
      }
    }
  }

  isFromGem(fqn: string): boolean {
    return !own(this.#app, fqn) && !own(this.rails, fqn) && own(this.#gems, fqn) !== undefined;
  }

  isCovered(gem: string): boolean {
    return this.names.gemOf?.(gem.replaceAll(/[-_]/g, ""))?.isCovered ?? true;
  }

  #addDeviseHelpers({ deviseScopes = [], inflector }: Names): void {
    const mappings = deviseScopes
      .filter((scope) => inflector !== UNINFLECTED || !/\W/.test(scope))
      .map((scope) => scope.replace(/<(\w+)>/, (_, word: string) => inflector.singularize(word)));
    const helpers = mappings.flatMap((m) => [`current_${m}`, `${m}_signed_in?`, `${m}_session`]);
    const filters = mappings.map((mapping) => `authenticate_${mapping}!`);
    const lists = { includes: [], extends: [], class: [], included: [], scopes: [] };
    this.#addGem("devise", {
      [DEVISE_HELPERS]: { ...lists, instance: [...helpers, ...filters] },
      [VIEW]: { ...lists, instance: helpers },
    });
  }

  #addGem(gem: string, entities: Readonly<Record<string, GemEntity>>): void {
    for (const [fqn, entity] of Object.entries(entities)) {
      const known = (this.#gems[fqn] ??= {
        ...{ includes: [], extends: [], instance: {}, class: {}, included: {}, scopes: {} },
      });
      known.superclass ??= entity.superclass;
      known.includes.push(...entity.includes);
      known.extends.push(...entity.extends);
      for (const table of ["instance", "class", "included", "scopes"] as const) {
        for (const name of entity[table]) {
          if (!Object.hasOwn(known[table], name)) known[table][name] = gem;
        }
      }
    }
  }

  gemOf({ owner, receiver }: Call): GemOwner | undefined {
    if (receiver === null || !("const" in receiver)) return undefined;
    const { const: name } = receiver;
    const [root] = name.replace(/^::/, "").split("::");
    const known = [name, root].map((constant) => this.constant(constant, owner));
    if (known.some((fqn) => fqn !== undefined && own(this.#app, fqn))) return undefined;
    const isKnown = known[1] !== undefined && !this.isFromGem(known[1]);
    return this.names.gemOf?.(name, isKnown);
  }

  recordKind(type: Type | null): "record" | "relation" | null {
    if (type === null) return null;
    if (isRelation(type)) return "relation";
    return this.#isA(type.name, "ActiveRecord::Base") ? "record" : null;
  }

  modelsOf(file: string): string[] {
    return own(this.#models, file) ?? [];
  }

  dependencies(fqn: string): Dependency[] {
    const { includes = [], associations = {} } = own(this.#app, fqn) ?? {};
    const found: Dependency[] = [];
    const add = (needed: string | undefined, link?: Dependency["link"]): void => {
      const file = needed && own(this.#files, needed);
      if (file) found.push({ file, link });
    };
    add(this.#parent(fqn));
    for (const name of includes) add(this.constant(name, fqn), { macro: "include", name });
    for (const [name, { macro, through }] of Object.entries(associations)) {
      const target = this.#association(fqn, name, "instance")?.name;
      if (macro === "belongs_to") add(target, { macro, name });
      if (through === undefined) continue;
      add(this.#association(fqn, through, "instance")?.name, { macro, name, through });
      add(target, { macro, name, through });
    }
    return found;
  }

  constant(name: string, from: string): string | undefined {
    const key = `${from} ${name}`;
    if (!this.#constants.has(key)) this.#constants.set(key, this.#constantIn(name, from));
    return this.#constants.get(key);
  }

  #constantIn(name: string, from: string): string | undefined {
    const nesting = name.startsWith("::") || from === "" ? [] : from.split("::");
    const path = name.replace(/^::/, "");
    for (let i = nesting.length; i >= 0; i--) {
      const fqn = [...nesting.slice(0, i), path].join("::");
      if (own(this.#app, fqn) || own(this.rails, fqn) || own(this.#gems, fqn)) return fqn;
    }
    return undefined;
  }

  #lookup(fqn: string, side: Side | "mixin", name: string, seen = new Set<string>()): Found | null {
    if (seen.has(`${side} ${fqn}`)) return null;
    seen.add(`${side} ${fqn}`);
    const app = own(this.#app, fqn);
    const rails = own(this.rails, fqn);
    const table = side === "instance" ? "instance" : "class";
    const generated = app && this.#generated(fqn, app, table, name);
    if (generated) return generated;
    if (app?.[table].includes(name)) return { returns: () => this.#valueOf(fqn, table, name) };
    if (side !== "instance" && app?.scopes.includes(name)) return { isScope: true };
    if (fqn === URL_FOR && side === "instance" && this.#routes.has(name)) return {};
    if (fqn === RAKE && RAKE_CALLS.has(name)) return {};
    if (fqn === "ActionCable::Channel::Base" && this.#identifiers.has(name)) return {};
    const method = own(side === "mixin" ? rails?.included : rails?.[side], name);
    if (method) return { api: `${fqn}${side === "instance" ? "#" : "."}${name}`, method };
    const gems = own(this.#gems, fqn);
    const gem = own(side === "mixin" ? gems?.included : gems?.[side], name);
    if (gem) return { gem, isScope: side !== "instance" && own(gems!.scopes, name) !== undefined };
    if (side === "instance" && this.#isColumn(fqn, name)) return {};
    const mixins = (key: "includes" | "extends"): string[] =>
      [gems, app, rails].flatMap((entity) => entity?.[key] ?? []).reverse();
    const [includes, extended] = [mixins("includes"), mixins("extends")];
    if (side === "instance") extended.length = 0;
    if (side === "mixin") extended.unshift(`::${fqn}::ClassMethods`);
    for (const [i, mixin] of [...extended, ...includes].entries()) {
      const as = side === "instance" || i < extended.length ? "instance" : "mixin";
      const module = mixin === "self" ? fqn : this.constant(mixin, fqn);
      const found = module === undefined ? null : this.#lookup(module, as, name, seen);
      if (found) return found;
    }
    const parent = side === "mixin" ? undefined : this.#parent(fqn);
    return parent === undefined ? null : this.#lookup(parent, side, name, seen);
  }

  #generated(fqn: string, app: AppEntity, side: Side, name: string): Found | null {
    const { singularize, pluralize } = this.names.inflector;
    if (side === "class") return app.enums.some((e) => pluralize(e) === name) ? {} : null;
    const association = own(app.associations, name);
    if (association) return { association, returns: () => this.#association(fqn, name) };
    const ids = /^(\w+)_ids=?$/.exec(name)?.[1];
    if (Object.keys(app.associations).some((a) => singularize(a) === ids)) return {};
    const [, built] = /^(?:build|create|reload|reset)_(\w+?)!?$/.exec(name) ?? [];
    if (built !== undefined && own(app.associations, built)) {
      return { returns: () => this.#association(fqn, built, "instance") };
    }
    const isAttribute = attributesOf(name).some(
      (a) => app.attributes.includes(a) || Object.hasOwn(app.associations, a),
    );
    return isAttribute && !app.instance.includes(name) ? {} : null;
  }

  #isColumn(fqn: string, name: string): boolean {
    if (!this.#columnsOf.has(fqn)) this.#columnsOf.set(fqn, this.#columns(fqn));
    const columns = this.#columnsOf.get(fqn);
    return columns !== undefined && attributesOf(name).some((a) => columns.has(a));
  }

  #parent(fqn: string): string | undefined {
    const superclass = [this.#app, this.rails, this.#gems]
      .map((table) => own<{ superclass?: string | null }>(table, fqn)?.superclass)
      .find((found) => found != null);
    if (superclass == null) return undefined;
    return this.constant(superclass, fqn.split("::").slice(0, -1).join("::"));
  }

  #isA(fqn: string, ancestor: string, seen: string[] = []): boolean {
    if (fqn === ancestor) return true;
    const parent = this.#parent(fqn);
    if (parent === undefined || seen.includes(parent)) return false;
    return this.#isA(parent, ancestor, [...seen, parent]);
  }

  #columns(fqn: string): ReadonlySet<string> | undefined {
    const { columns, acronyms, inflector } = this.names;
    const table = own(this.#app, fqn)?.table;
    if (!this.#isA(fqn, "ActiveRecord::Base")) return undefined;
    if (table !== undefined) return own(columns, table);
    const [, scope, constant] = /^(?:(.+)::)?([^:]+)$/.exec(fqn)!;
    const undecorated = inflector.pluralize(underscore(constant, acronyms));
    const prefix = scope === undefined ? "" : `${underscore(scope, acronyms)}_`;
    return [`${prefix}${undecorated}`, undecorated]
      .map((name) => own(columns, name))
      .find((found) => found !== undefined);
  }

  #association(fqn: string, name: string, side?: "instance", seen: string[] = []): Type | null {
    const { acronyms, inflector } = this.names;
    const { singularize } = inflector;
    const association = this.find({ name: fqn, side: "instance" }, name)?.association;
    const key = `${fqn} ${name}`;
    if (association === undefined || association.dynamic || seen.includes(key)) return null;
    const { macro, through, source } = association;
    const isMany = /many/.test(macro);
    const given = association.class_name ?? association.source_type;
    const word = isMany ? singularize(name) : name;
    let model = this.constant(given ?? camelize(word, acronyms), fqn);
    if (through !== undefined && given === undefined) {
      const path = [...seen, key];
      const via = this.#association(fqn, through, "instance", path);
      const sources = source === undefined ? [singularize(name), name] : [source];
      const target = sources.find((s) => via && this.find(via, s)?.association);
      if (via && target) model = this.#association(via.name, target, "instance", path)?.name;
    }
    if (model === undefined) return null;
    if (isMany && side === undefined) return { name: COLLECTION, side: "instance", model };
    return { name: model, side: "instance" };
  }

  #valueOf(owner: string, side: Side, name: string): Type | null {
    const [file, value] = this.#returns[`${owner} ${side} ${name}`] ?? [];
    return file === undefined ? null : this.#receiver(file, owner, value.receiver).type;
  }

  #receiver(file: string, owner: string, receiver: Receiver): Received {
    if ("const" in receiver) {
      const constant = this.constant(receiver.const, owner);
      const type: Type | null = constant === undefined ? null : { name: constant, side: "class" };
      return { type, label: receiver.label ?? receiver.const };
    }
    if ("call" in receiver) {
      const { returned, chain } = this.resolve(file, receiver.call);
      return { type: returned, label: receiver.label ?? chain };
    }
    const { code, literal, label = code } = receiver;
    return { type: literal ? { name: code, side: "instance" } : null, label };
  }

  resolve(file: string, index: number): Resolved {
    const key = `${file} ${index}`;
    const known = this.#resolved.get(key);
    if (known) return known;
    const call = this.calls[file].calls[index];
    const { name, owner, receiver } = call;
    const side = call.side === "instance" ? "instance" : "class";
    const label = owner || file;
    const resolved: Resolved = { type: null, found: null, returned: null, label, chain: name };
    this.#resolved.set(key, resolved);
    if (receiver === null) {
      [resolved.type, resolved.found] = this.onSelf(file, call) ?? [{ name: owner, side }, null];
    } else {
      Object.assign(resolved, this.#receiver(file, owner, receiver));
      resolved.found = this.find(resolved.type ?? { name: "Object", side: "instance" }, name);
      resolved.chain = `${resolved.label}.${name}`;
    }
    resolved.returned = this.returned(resolved.type, name, resolved.found);
    return resolved;
  }

  find(type: Type, name: string): Found | null {
    const key = `${type.name} ${type.side} ${type.model ?? ""} ${name}`;
    let found = this.#found.get(key);
    if (found === undefined) this.#found.set(key, (found = this.#findIn(type, name)));
    return found;
  }

  #findIn({ name: fqn, side, model }: Type, name: string): Found | null {
    const extended = /^(.+)::ClassMethods$/.exec(fqn)?.[1];
    const literal = /^(?:(Integer|Float)|Array|Hash|Range)$/.exec(fqn);
    const parents = literal ? [literal[1] ? "Numeric" : "Enumerable"] : [];
    const roots = side === "class" ? ["Class", "Module"] : parents;
    const isModule = own(this.#app, fqn)?.module === true;
    const includers = own(this.#includers, fqn) ?? [];
    const hosts = isModule ? [...includers, ...this.#hosts(this.#files[fqn])] : [];
    if (side === "class" && this.#isA(fqn, "ActiveSupport::CurrentAttributes")) {
      const current = this.#lookup(fqn, "instance", name);
      if (current) return current;
    }
    if (fqn === RSPEC && isChained(name)) {
      return { gem: "rspec-expectations", returns: () => ({ name: RSPEC, side: "instance" }) };
    }
    if (fqn === LOGGER && LOG_CALL.test(name)) return {};
    if (fqn === ENV && name.endsWith("?")) return this.#lookup(fqn, side, name) ?? {};
    for (const type of [fqn, ...hosts]) {
      const found = this.#lookup(type, side, name);
      if (found) return found;
    }
    if (extended !== undefined) return this.find({ name: extended, side: "class" }, name);
    if (isRelation({ name: fqn, side })) {
      const chained = this.#lookup("ActiveRecord::QueryMethods::WhereChain", "instance", name);
      const scoped =
        chained ?? (model === undefined ? null : this.find({ name: model, side: "class" }, name));
      if (scoped) return scoped;
    }
    for (const root of [...roots, "Object"]) {
      const inherited = this.#lookup(root, "instance", name);
      if (inherited) return inherited;
    }
    const target = side === "instance" ? own(DELEGATES_MISSING, fqn) : undefined;
    return target ? this.find({ ...target, side }, name) : null;
  }

  #hosts(file: string): string[] {
    if (!this.#hostsOf.has(file)) this.#hostsOf.set(file, this.#hostsIn(file));
    return this.#hostsOf.get(file)!;
  }

  #hostsIn(file: string): string[] {
    const known = HOSTS.find(([glob]) => isPathMatch(`**/${glob}`, file))?.slice(1);
    const hosts = known ?? (TEST_DIR.test(file) ? ["ActiveSupport::TestCase"] : []);
    if (known === undefined && this.#isSpec(file)) {
      const types = this.#specTypes.get(file) ?? [];
      const isUntyped = types.length === 0 || types.includes(null);
      const typed = SPEC_HOSTS.filter(
        ([type, directories]) => types.includes(type) || (isUntyped && directories.test(file)),
      );
      hosts.unshift(...typed.map(([, , host]) => host));
    }
    return hosts.includes(VIEW) ? [...this.#helpers, ...hosts] : hosts;
  }

  #isSpec(file: string): boolean {
    return this.names.gems?.has("rspec-core") === true && TEST_DIR.test(file);
  }

  #inDsl(dsl: string, name: string): [Type, Found] | null {
    const owners = (DSLS[dsl] ?? []).filter((fqn) => own(this.#gems, fqn));
    for (const fqn of owners) {
      const type: Type = { name: fqn, side: "instance" };
      const found = this.find(type, name);
      if (found?.gem) return [type, found];
    }
    if (owners.length === 0 || !MACHINE_KEYS.test(name)) return null;
    return [{ name: owners[0], side: "instance" }, { gem: dsl }];
  }

  #inSpec(owner: string, name: string): [Type, Found] | null {
    const type: Type = { name: owner, side: "instance" };
    const method = rspecMethod(name);
    if (method) {
      const returns = () =>
        method.isChainable ? ({ name: RSPEC, side: "instance" } as const) : null;
      return [type, { gem: method.gem, returns }];
    }
    const hasFactories = this.names.gems?.has("factory_bot") === true;
    return hasFactories && isFactory(name) ? [type, { gem: "factory_bot" }] : null;
  }

  onSelf(file: string, call: Call): [Type, Found] | null {
    const { owner, side, name, within } = call;
    const inDsl = within === undefined ? null : this.#inDsl(within, name);
    if (inDsl) return inDsl;
    const isSpec = this.#isSpec(file);
    const isGlobal = this.#globals.has(`${globalScope(file)} ${name}`);
    const known: [Type, Found] = [{ name: owner, side: "instance" }, {}];
    if (isSpec && isGlobal) return known;
    const sides: Side[] = side === "block" ? ["class", "instance"] : [side];
    for (const fqn of owner === "" ? ["", ...this.#hosts(file)] : [owner]) {
      for (const as of sides) {
        const found = this.find({ name: fqn, side: as }, name);
        if (found) return [{ name: fqn, side: as }, found];
      }
    }
    if (isGlobal) return known;
    return isSpec ? this.#inSpec(owner, name) : null;
  }

  returned(type: Type | null, name: string, found: Found | null): Type | null {
    if (type === null) return null;
    if (name === "class") return { name: type.name, side: "class" };
    if (type.name === "Pathname" && PATHNAME_RETURNS.test(name)) return type;
    const returns = found?.returns?.();
    if (returns) return returns;
    const model = isRelation(type) ? type.model : type.name;
    if (found?.isScope) return { name: RELATION, side: "instance", model };
    if (type.name === RETURNS.params && /^(require|permit!?|expect|slice|except)$/.test(name)) {
      return type;
    }
    const api = found?.api ?? "";
    const known = own(RETURNS, /^Action(Controller|View)::/.test(api) ? name : api);
    if (known) return { name: known, side: "instance" };
    const isQuerying = isRelation(type) || (type.side === "class" && /^ActiveRecord::/.test(api));
    if (isQuerying && model !== undefined && RECORD_RETURNS.test(name)) {
      return { name: model, side: "instance" };
    }
    if (type.side === "class" && name === "new") return { name: type.name, side: "instance" };
    const isQuery =
      RELATION_RETURNS.test(name) ||
      own(this.rails["ActiveRecord::QueryMethods"]?.instance, name) ||
      own(this.rails["ActiveRecord::SpawnMethods"]?.instance, name);
    return isQuerying && isQuery ? { name: RELATION, side: "instance", model } : null;
  }
}

function readLevel(files: [string, CallFile][], resolver: Resolver): LevelUses {
  const uses = { calls: 0 } as LevelUses;
  for (const kind of KINDS) uses[kind] = [];
  const rows = new Map<string, Use>();
  const record = (kind: (typeof KINDS)[number], name: string, site: string, at?: string): void => {
    let use = rows.get(`${kind} ${name}`);
    if (use === undefined) {
      rows.set(`${kind} ${name}`, (use = { name, at, count: 0, sites: [] }));
      uses[kind].push(use);
    }
    use.count++;
    use.sites.push(site);
  };
  for (const [file, { calls }] of files) {
    for (const [i, call] of calls.entries()) {
      const { name, line, core, on } = call;
      const { type, found, label } = resolver.resolve(file, i);
      const site = `${file}:${line}`;
      if (found?.method) {
        const [at, status] = found.method;
        uses.calls++;
        if (status !== "ported") record(status, found.api!, site, at);
      } else if (found?.gem) {
        const isCovered = resolver.isCovered(found.gem);
        const used = call.receiver === null ? name : `${label}.${name}`;
        record(isCovered ? "coveredGems" : "unportedGems", used, site, found.gem);
      } else if (!found && !core && !(type && on.includes(nativeOf(type)))) {
        const gem = resolver.gemOf(call);
        const isUnknown = type === null || resolver.isFromGem(type.name);
        const kind = isUnknown ? "unresolved" : "undefined";
        if (gem === undefined) record(kind, `${label}.${name}`, site);
        else
          record(gem.isCovered ? "coveredGems" : "unportedGems", `${label}.${name}`, site, gem.gem);
      }
    }
  }
  for (const use of rows.values()) use.sites = [...new Set(use.sites)];
  for (const kind of KINDS) uses[kind].sort((a, b) => b.count - a.count);
  return uses;
}

export function readReadiness(
  levels: App["levels"],
  rails: RailsManifest,
  files: Readonly<Record<string, CallFile>>,
  names?: Names,
): Readiness {
  const resolver = new Resolver(rails.entities, files, names, rails.gemEntities);
  const readiness: Readiness = { rails: rails.version, levels: {} };
  if (names?.unread?.length) readiness.unread = names.unread;
  for (const level of LEVELS) {
    const own = Object.entries(files).filter(([file]) => {
      if (levelOf(file, levels) !== level) return false;
      const { exclude } = levels[level];
      if (exclude.some((e) => e.path && !e.item && isPathMatch(e.path, file))) return false;
      return disabledFor(file, level, levels) === undefined;
    });
    if (own.length > 0) readiness.levels[level] = readLevel(own, resolver);
  }
  return readiness;
}

export function readinessLines(
  name: string,
  readiness: Readiness,
  isDetailed: boolean,
  isAll = false,
): string[] {
  const lines = [`${name} readiness, against Rails ${readiness.rails}:`];
  lines.push(...(readiness.unread ?? []).map((unread) => `  unknown columns: ${unread}`));
  for (const [level, found] of Object.entries(readiness.levels)) {
    if (found === undefined) continue;
    const [unported, skipped, unresolved, unknown, covered, uncovered] = KINDS.map((kind) =>
      found[kind].reduce((n, use) => n + use.count, 0),
    );
    lines.push(
      `  ${level}: ${found.calls} calls to Rails, ${unported} to ${found.unported.length} unported APIs, ` +
        `${skipped} to names trails does not mirror, ${unresolved} on an unresolved receiver, ` +
        `${unknown} to an unknown method, ${covered} to gems trails covers, ` +
        `${uncovered} to gems with no port`,
    );
    const apis = isAll ? found.unported : found.unported.slice(0, NAMES_SHOWN);
    for (const { name: api, at, count, sites } of apis) {
      const rest = isAll ? 0 : sites.length - SITES_SHOWN;
      const shown = rest > 0 ? [...sites.slice(0, SITES_SHOWN), `and ${rest} more`] : sites;
      lines.push(`      - ${api} (${at}): ${count}`, ...shown.map((site) => `          ${site}`));
    }
    const left = found.unported.length - apis.length;
    if (left > 0) lines.push(`      - and ${left} more unported`);
    for (const kind of isDetailed ? KINDS.slice(1) : []) {
      const shown = isAll ? found[kind] : found[kind].slice(0, NAMES_SHOWN);
      for (const { name: api, at, count, sites } of shown) {
        lines.push(`      ? ${kind} ${api}: ${count} (${at ?? listed(sites, isAll)})`);
      }
      const rest = found[kind].length - shown.length;
      if (rest > 0) lines.push(`      ? and ${rest} more ${kind}`);
    }
  }
  return lines;
}
