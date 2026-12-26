import { LEVELS, disabledFor, isPathMatch, levelOf, type Level } from "./levels.js";
import type { App } from "./load-config.js";

export type RailsStatus = "ported" | "unported" | "skipped";
export type RailsMethod = [at: string, status: RailsStatus];

export interface RailsEntity {
  superclass?: string;
  includes: string[];
  extends: string[];
  instance: Record<string, RailsMethod>;
  class: Record<string, RailsMethod>;
  included?: Record<string, RailsMethod>;
}

export interface RailsManifest {
  version: string;
  entities: Record<string, RailsEntity>;
}

interface AppEntity {
  module: boolean;
  superclass: string | null;
  includes: string[];
  extends: string[];
  instance: string[];
  class: string[];
  scopes: string[];
}

type Receiver = { const: string } | { call: number } | { literal: string } | { code: string };

interface Call {
  name: string;
  line: number;
  owner: string;
  side: "instance" | "class" | "block";
  receiver: Receiver | null;
  core: boolean;
  list: boolean;
}

export interface CallFile {
  entities: Record<string, AppEntity>;
  calls: Call[];
}

export interface Use {
  name: string;
  at?: string;
  count: number;
  sites: string[];
}

const KINDS = ["unported", "skipped", "unresolved", "undefined"] as const;

export type LevelReadiness = { calls: number } & { [K in (typeof KINDS)[number]]: Use[] };

export interface Readiness {
  rails: string;
  levels: { [L in Level]?: LevelReadiness };
}

type Side = "instance" | "class";
type Type = { name: string; side: Side; model?: string };
type Found = { api?: string; method?: RailsMethod; isScope?: boolean };

const RELATION = "ActiveRecord::Relation";
const PARAMETERS = "ActionController::Parameters";
const VIEW = "ActionView::Base";

const RETURNS: Readonly<Record<string, string>> = {
  params: PARAMETERS,
  request: "ActionDispatch::Request",
  response: "ActionDispatch::Response",
  cookies: "ActionDispatch::Cookies::CookieJar",
  flash: "ActionDispatch::Flash::FlashHash",
  session: "ActionDispatch::Request::Session",
};
const RAILS_RETURNS: Readonly<Record<string, string>> = {
  "Rails.application": "Rails::Application",
  "Rails::Application#config": "Rails::Application::Configuration",
  "Rails::Engine#routes": "ActionDispatch::Routing::RouteSet",
  "ActiveModel::Validations#errors": "ActiveModel::Errors",
};
const PARAMETERS_RETURNS = /^(require|permit!?|expect|slice|except)$/;
const RECORD_RETURNS = /^(new|build|find|find_by|first|last|take|sole|(find_or_)?create(_by)?)!?$/;

const HOSTS: readonly (readonly [glob: string, ...hosts: string[]])[] = [
  ["app/controllers/**", "ApplicationController", "ActionController::Base"],
  ["app/models/**", "ApplicationRecord", "ActiveRecord::Base"],
  ["app/jobs/**", "ApplicationJob", "ActiveJob::Base"],
  ["app/mailers/**", "ApplicationMailer", "ActionMailer::Base"],
  ["app/channels/**", "ApplicationCable::Channel", "ActionCable::Channel::Base"],
  ["app/{views,helpers}/**", VIEW],
  ["config/{routes.rb,routes/**}", "ActionDispatch::Routing::Mapper"],
  ["config/{environments,initializers}/**", "Rails::Application"],
  ["test/**", "ActiveSupport::TestCase"],
];

function own<T>(table: Readonly<Record<string, T>> | undefined, key: string): T | undefined {
  return table && Object.hasOwn(table, key) ? table[key] : undefined;
}

export class Resolver {
  readonly #app: Record<string, AppEntity> = {};
  readonly #helpers: string[] = [];
  readonly #files: Record<string, string> = {};

  constructor(
    private readonly rails: RailsManifest["entities"],
    files: Readonly<Record<string, CallFile>>,
  ) {
    for (const [file, { entities }] of Object.entries(files)) {
      if (file.startsWith("app/helpers/")) this.#helpers.push(...Object.keys(entities));
      for (const [name, entity] of Object.entries(entities)) {
        this.#files[name] ??= file;
        const empty = { includes: [], extends: [], instance: [], class: [], scopes: [] };
        const known = (this.#app[name] ??= { ...entity, ...empty });
        known.superclass ??= entity.superclass;
        for (const key of ["includes", "extends", "instance", "class", "scopes"] as const) {
          known[key].push(...entity[key]);
        }
      }
    }
  }

  constant(name: string, from: string): string | undefined {
    const nesting = name.startsWith("::") || from === "" ? [] : from.split("::");
    const path = name.replace(/^::/, "");
    for (let i = nesting.length; i >= 0; i--) {
      const fqn = [...nesting.slice(0, i), path].join("::");
      if (own(this.#app, fqn) || own(this.rails, fqn)) return fqn;
    }
    return undefined;
  }

  #lookup(fqn: string, side: Side | "mixin", name: string, seen = new Set<string>()): Found | null {
    if (seen.has(`${side} ${fqn}`)) return null;
    seen.add(`${side} ${fqn}`);
    const app = own(this.#app, fqn);
    const rails = own(this.rails, fqn);
    const table = side === "instance" ? "instance" : "class";
    if (app?.[table].includes(name)) return {};
    if (side !== "instance" && app?.scopes.includes(name)) return { isScope: true };
    const method = own(side === "mixin" ? rails?.included : rails?.[side], name);
    if (method) return { api: `${fqn}${side === "instance" ? "#" : "."}${name}`, method };
    const includes = [...(app?.includes ?? []), ...(rails?.includes ?? [])].reverse();
    const extended = [...(app?.extends ?? []), ...(rails?.extends ?? [])].reverse();
    if (side === "instance") extended.length = 0;
    if (side === "mixin") extended.unshift("ClassMethods");
    for (const [i, mixin] of [...extended, ...includes].entries()) {
      const as = side === "instance" || i < extended.length ? "instance" : "mixin";
      const module = mixin === "self" ? fqn : this.constant(mixin, fqn);
      const found = module === undefined ? null : this.#lookup(module, as, name, seen);
      if (found) return found;
    }
    const superclass = app?.superclass ?? rails?.superclass;
    if (side === "mixin" || superclass == null) return null;
    const parent = this.constant(superclass, fqn.split("::").slice(0, -1).join("::"));
    return parent === undefined ? null : this.#lookup(parent, side, name, seen);
  }

  find({ name: fqn, side, model }: Type, name: string): Found | null {
    const extended = /^(.+)::ClassMethods$/.exec(fqn)?.[1];
    const parent = /^(Integer|Float)$/.test(fqn) ? "Numeric" : "Enumerable";
    const isLiteral = /^(Integer|Float|Array|Hash|Range)$/.test(fqn);
    const roots = side === "class" ? ["Class", "Module"] : isLiteral ? [parent] : [];
    const isModule = own(this.#app, fqn)?.module === true;
    for (const type of [fqn, ...(isModule ? this.#hosts(this.#files[fqn]) : [])]) {
      const found = this.#lookup(type, side, name);
      if (found) return found;
    }
    if (extended !== undefined) return this.find({ name: extended, side: "class" }, name);
    if (fqn === RELATION) {
      const chained = this.#lookup("ActiveRecord::QueryMethods::WhereChain", "instance", name);
      const scoped = chained ?? (model === undefined ? null : this.#lookup(model, "class", name));
      if (scoped) return scoped;
    }
    for (const root of [...roots, "Object"]) {
      const inherited = this.#lookup(root, "instance", name);
      if (inherited) return inherited;
    }
    return null;
  }

  #hosts(file: string): string[] {
    const hosts = HOSTS.find(([glob]) => isPathMatch(glob, file))?.slice(1) ?? [];
    return hosts.includes(VIEW) ? [...this.#helpers, ...hosts] : hosts;
  }

  onSelf(file: string, { owner, side, name }: Call): [Type, Found] | null {
    const sides: Side[] = side === "block" ? ["class", "instance"] : [side];
    for (const fqn of owner === "" ? ["", ...this.#hosts(file)] : [owner]) {
      for (const as of sides) {
        const found = this.find({ name: fqn, side: as }, name);
        if (found) return [{ name: fqn, side: as }, found];
      }
    }
    return null;
  }

  returned(type: Type | null, name: string, found: Found | null): Type | null {
    if (type === null) return null;
    if (name === "class") return { name: type.name, side: "class" };
    const model = type.name === RELATION ? type.model : type.name;
    if (found?.isScope) return { name: RELATION, side: "instance", model };
    if (type.name === PARAMETERS && PARAMETERS_RETURNS.test(name)) return type;
    const api = found?.api ?? "";
    const returns = own(RAILS_RETURNS, api);
    if (returns) return { name: returns, side: "instance" };
    if (/^Action(Controller|View)::/.test(api) && own(RETURNS, name)) {
      return { name: RETURNS[name], side: "instance" };
    }
    const isQuerying =
      type.name === RELATION || (type.side === "class" && /^ActiveRecord::/.test(api));
    if (isQuerying && model !== undefined && RECORD_RETURNS.test(name)) {
      return { name: model, side: "instance" };
    }
    if (type.side === "class" && name === "new") return { name: type.name, side: "instance" };
    const isQuery =
      own(this.rails["ActiveRecord::QueryMethods"]?.instance, name) ??
      own(this.rails["ActiveRecord::SpawnMethods"]?.instance, name);
    return isQuerying && isQuery ? { name: RELATION, side: "instance", model } : null;
  }
}

function readLevel(files: [string, CallFile][], resolver: Resolver): LevelReadiness {
  const uses: LevelReadiness = {
    calls: 0,
    unported: [],
    skipped: [],
    unresolved: [],
    undefined: [],
  };
  const record = (kind: (typeof KINDS)[number], name: string, site: string, at?: string): void => {
    let use = uses[kind].find((u) => u.name === name);
    if (use === undefined) uses[kind].push((use = { name, at, count: 0, sites: [] }));
    use.count++;
    if (!use.sites.includes(site)) use.sites.push(site);
  };
  for (const [file, { calls }] of files) {
    const types: (Type | null)[] = [];
    const labels: string[] = [];
    for (const call of calls) {
      const { name, line, owner, receiver, list } = call;
      let type: Type | null = null;
      let label = owner || file;
      let found: Found | null = null;
      if (receiver === null) {
        const side = call.side === "instance" ? "instance" : "class";
        [type, found] = resolver.onSelf(file, call) ?? [{ name: owner, side }, null];
      } else if ("const" in receiver) {
        label = receiver.const;
        const constant = resolver.constant(receiver.const, owner);
        if (constant !== undefined) type = { name: constant, side: "class" };
      } else if ("call" in receiver) {
        type = types[receiver.call];
        label = labels[receiver.call];
      } else if ("literal" in receiver) {
        label = receiver.literal;
        type = { name: receiver.literal, side: "instance" };
      } else {
        label = receiver.code;
      }
      if (receiver) found = resolver.find(type ?? { name: "Object", side: "instance" }, name);
      types.push(resolver.returned(type, name, found));
      labels.push(receiver === null ? name : `${label}.${name}`);
      const site = `${file}:${line}`;
      if (found?.method) {
        const [at, status] = found.method;
        uses.calls++;
        if (status !== "ported") record(status, found.api!, site, at);
      } else if (!found && !call.core && !(type?.name === RELATION && list)) {
        record(type === null ? "unresolved" : "undefined", `${label}.${name}`, site);
      }
    }
  }
  for (const kind of KINDS) uses[kind].sort((a, b) => b.count - a.count);
  return uses;
}

export function readReadiness(
  levels: App["levels"],
  rails: RailsManifest,
  files: Readonly<Record<string, CallFile>>,
): Readiness {
  const resolver = new Resolver(rails.entities, files);
  const readiness: Readiness = { rails: rails.version, levels: {} };
  for (const level of LEVELS) {
    const own = Object.entries(files).filter(([file]) => {
      if (levelOf(file, levels) !== level) return false;
      const { exclude } = levels[level];
      if (exclude.some((e) => e.item === undefined && isPathMatch(e.path, file))) return false;
      return disabledFor(file, level, levels) === undefined;
    });
    if (own.length > 0) readiness.levels[level] = readLevel(own, resolver);
  }
  return readiness;
}

export function readinessLines(name: string, readiness: Readiness, isDetailed: boolean): string[] {
  const lines = [`${name} readiness, against Rails ${readiness.rails}:`];
  for (const [level, found] of Object.entries(readiness.levels)) {
    if (found === undefined) continue;
    const [unported, skipped, unresolved, unknown] = KINDS.map((kind) =>
      found[kind].reduce((n, use) => n + use.count, 0),
    );
    lines.push(
      `  ${level}: ${found.calls} calls to Rails, ${unported} to ${found.unported.length} unported APIs, ` +
        `${skipped} to names trails does not mirror, ${unresolved} on an unresolved receiver, ` +
        `${unknown} to an unknown method`,
    );
    for (const { name: api, at, count, sites } of found.unported) {
      lines.push(`      - ${api} (${at}): ${count}`, ...sites.map((site) => `          ${site}`));
    }
    for (const kind of isDetailed ? KINDS.slice(1) : []) {
      for (const { name: api, at, count, sites } of found[kind]) {
        lines.push(`      ? ${kind} ${api}: ${count} (${at ?? sites.join(", ")})`);
      }
    }
  }
  return lines;
}
