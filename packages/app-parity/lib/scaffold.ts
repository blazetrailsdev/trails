import {
  candidatesFor,
  extractRuby,
  parseRuby,
  rubyTestFileToTs,
  type RubyFile,
  type RubyMacro,
  type RubyMethod,
  type RubyOwner,
} from "./app-compare.js";
import { rubyFileToTs, rubyMethodToTs, snakeToCamel } from "./conventions.js";
import { DATABASE_YML, schemaLevelOf } from "./databases.js";
import { parseLockfile, type Lockfile } from "./deps.js";
import { disabledFor, isPathMatch, levelOf, roleOf, type ResolvedLevels } from "./levels.js";
import type { App } from "./load-config.js";
import { CODE_KEYS, LAMBDA, NON_LITERAL } from "./models.js";
import { ParityError } from "./parity-error.js";
import { keyOf, renderMigration, renderSchema } from "./scaffold-schema.js";
import { isOptions, missingMigrations, schemaTsFiles } from "./schema.js";
import { File, getFs, getPath } from "./sibling.js";

const EXTERNAL: Readonly<Record<string, readonly [name: string, module: string]>> = {
  "ActiveRecord::Base": ["Base", "@blazetrails/activerecord"],
  "ActiveSupport::CurrentAttributes": ["CurrentAttributes", "@blazetrails/activesupport"],
  "ActiveModel::Model": ["Model", "@blazetrails/activemodel"],
  "ActionController::Base": ["ActionController.Base", "@blazetrails/actionpack"],
  "ActionController::API": ["ActionController.API", "@blazetrails/actionpack"],
  "ActionMailer::Base": ["Base", "@blazetrails/actionmailer"],
  "ActiveJob::Base": ["Base", "@blazetrails/activejob"],
  "ActionCable::Channel::Base": ["Base", "@blazetrails/actioncable/channel/base"],
  "ActionCable::Connection::Base": ["Base", "@blazetrails/actioncable/connection/base"],
  StandardError: ["StandardError", "@blazetrails/ruby-compat"],
};

const AUGMENTED: Readonly<Record<string, string>> = {
  has_one_attached: "@blazetrails/activestorage",
  has_many_attached: "@blazetrails/activestorage",
  has_rich_text: "@blazetrails/actiontext",
};

const COLUMN_NAMED = /^(enum|store|store_accessor|serialize|has_secure_password|validates.*)$/;

const ASSOCIATION = /^(has_(many|one|and_belongs_to_many)|belongs_to|delegated_type)$/;

const RESERVED =
  /^(break|case|catch|class|const|continue|debugger|default|delete|do|else|enum|export|extends|false|finally|for|function|if|implements|import|in|instanceof|interface|let|new|null|package|private|protected|public|return|static|super|switch|this|throw|true|try|typeof|var|void|while|with|yield|await|arguments|eval)$/;

const shortName = (constant: string): string => constant.split("::").at(-1)!;

const isConstant = (name: string): boolean => /^(::)?[A-Z]\w*(::[A-Z]\w*)*$/.test(name);

const methodName = (name: string): string => rubyMethodToTs(name)?.[0] ?? snakeToCamel(name);

function braced(members: readonly string[]): string {
  return members.length > 0 ? `{\n${members.join("\n\n")}\n}` : "{}";
}

function ownersOf({ owners = {}, methods, models = {} }: RubyFile): [string, RubyOwner][] {
  return Object.entries(owners).filter(([owner, { superclass, abstract }]) => {
    if (superclass !== null || abstract || (models[owner] ?? []).length > 0) return true;
    if (methods.some((m) => m.owner === owner)) return true;
    return !Object.keys(owners).some((other) => other.startsWith(`${owner}::`));
  });
}

function exportNames(info: RubyFile): Map<string, string> {
  const names = new Map<string, string>();
  for (const [owner] of ownersOf(info)) {
    const isTaken = [...names.values()].includes(shortName(owner));
    names.set(owner, isTaken ? owner.replaceAll("::", "") : shortName(owner));
  }
  return names;
}

type Home = { file: string; name: string };

function homesOf(rubyFiles: Record<string, RubyFile>): Map<string, Home> {
  const homes = new Map<string, Home>();
  for (const [file, info] of Object.entries(rubyFiles)) {
    for (const [owner, name] of exportNames(info)) {
      const path = `/${owner.replaceAll("::", "/").toLowerCase()}.rb`;
      const isOwn = file.replaceAll("_", "").endsWith(path);
      if (!homes.has(owner) || isOwn) homes.set(owner, { file, name });
    }
  }
  return homes;
}

function homeOf(constant: string, from: string, homes: Map<string, Home>) {
  const nesting = constant.startsWith("::") ? [] : from.split("::");
  return [...nesting.map((_, i) => nesting.slice(0, nesting.length - i)), []]
    .map((scope) => [...scope, constant.replace(/^::/, "")].join("::"))
    .filter((name) => name !== from)
    .flatMap((owner) => ({ owner, ...homes.get(owner) }))
    .find(({ file }) => file !== undefined);
}

class ScaffoldedFile {
  readonly #imports = new Map<string, Set<string>>();
  readonly #sources = new Map<string, string>();
  readonly #unknown: string[] = [];
  readonly #own: Set<string>;
  readonly #names: Map<string, string>;
  readonly #waiting: Map<string, RubyOwner>;
  readonly #blocks: string[] = [];
  readonly #functions = new Set<string>();

  constructor(
    private readonly rubyFile: string,
    private readonly info: RubyFile,
    private readonly homes: Map<string, Home>,
  ) {
    this.#waiting = new Map(ownersOf(info));
    this.#names = exportNames(info);
    const functions = info.methods.filter((m) => m.singleton || m.owner === "");
    this.#own = new Set([...this.#names.values(), ...functions.map((m) => methodName(m.name))]);
  }

  render(): string {
    for (const [name] of this.#names) this.emit(name);
    this.#blocks.push(...this.functions(this.methodsOf("", false)));
    const imports = [...this.#imports]
      .sort(([a], [b]) => Number(a.startsWith(".")) - Number(b.startsWith(".")) || (a < b ? -1 : 1))
      .flatMap(([module, names]) => {
        const isShadowed = (n: string) => n.startsWith("type ") && names.has(n.slice(5));
        const named = [...names].filter((n) => !n.startsWith("* as ") && !isShadowed(n)).sort();
        const spaces = [...names].filter((n) => n.startsWith("* as "));
        return [
          ...(named.length > 0 ? [`import { ${named.join(", ")} } from "${module}";`] : []),
          ...(names.size === 0 ? ["type {}"] : spaces).map((n) => `import ${n} from "${module}";`),
        ];
      });
    return `${[imports.join("\n"), ...this.#unknown, ...this.#blocks].filter(Boolean).join("\n\n")}\n`;
  }

  private emit(name: string): void {
    const owner = this.#waiting.get(name);
    if (!this.#waiting.delete(name)) return;
    this.#blocks.push(owner!.class ? this.classFor(name, owner!) : this.moduleFor(name));
  }

  private use(name: string, module: string): string {
    const [root] = name.split(".");
    const names = this.#imports.get(module) ?? new Set<string>();
    this.#imports.set(module, names);
    if (!this.#own.has(root) && (this.#sources.get(root) ?? module) === module) {
      this.#sources.set(root, module);
      names.add(root);
      return name;
    }
    const words = module.replace(/^(@blazetrails|[./]+)\/|\.ts$/g, "").split(/\W/);
    const space = words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join("");
    names.add(`* as ${space}`);
    return `${space}.${name}`;
  }

  private constant(constant: string, owner: string, line: number): string {
    const home = homeOf(constant, owner, this.homes);
    if (home?.file === this.rubyFile) {
      this.emit(home.owner);
      return home.name!;
    }
    if (home) {
      const from = `/${File.dirname(rubyFileToTs(this.rubyFile))}`;
      const path = getPath().relative!(from, `/${rubyFileToTs(home.file!)}`);
      return this.use(home.name!, path.startsWith(".") ? path : `./${path}`);
    }
    const external = constant.replace(/^::/, "");
    if (Object.hasOwn(EXTERNAL, external)) return this.use(...EXTERNAL[external]);
    const name = this.#sources.has(shortName(constant)) || this.#own.has(shortName(constant));
    const local = name ? external.replaceAll("::", "") : shortName(constant);
    if (this.#sources.get(local) !== "") {
      this.#sources.set(local, "");
      this.#unknown.push(
        `// TODO ${this.rubyFile}:${line}: ${external} has no known port\ndeclare const ${local}: any;`,
      );
    }
    return local;
  }

  private raise(line: number): string {
    const error = this.use("NotImplementedError", "@blazetrails/ruby-compat");
    return `throw new ${error}("${this.rubyFile}:${line}");`;
  }

  private callable(line: number): string {
    return `(): never => { ${this.raise(line)} }`;
  }

  private value(value: unknown, key: string, line: number, codeKeys: readonly string[]): string {
    if (value === NON_LITERAL) {
      return ["if", "unless", "default"].includes(key)
        ? this.callable(line)
        : `(${this.callable(line)})()`;
    }
    if (value === LAMBDA) return this.callable(line);
    if (Array.isArray(value)) {
      return `[${value.map((v) => this.value(v, key, line, codeKeys)).join(", ")}]`;
    }
    if (isOptions(value)) return this.object(value, line, key === "values" ? null : codeKeys);
    if (typeof value !== "string") return JSON.stringify(value);
    if (/^(message|too(Short|Long)|wrongLength)$/.test(key)) return JSON.stringify(value);
    const isMethod = /^:\w/.test(value) || key === "if" || key === "unless";
    if (isMethod) return JSON.stringify(`:${methodName(value.replace(/^:/, ""))}`);
    return JSON.stringify(codeKeys.includes(key) ? snakeToCamel(value) : value);
  }

  private object(
    options: Record<string, unknown>,
    line: number,
    codeKeys: readonly string[] | null,
  ): string {
    const entries = Object.entries(options).map(([name, value]) => {
      const key = codeKeys === null ? name : snakeToCamel(name);
      const written = this.value(value, codeKeys === null ? "" : key, line, codeKeys ?? []);
      return name === "**" ? `...(${written} as object)` : `${keyOf(key)}: ${written}`;
    });
    return entries.length === 0 ? "{}" : `{ ${entries.join(", ")} }`;
  }

  private nameFor(row: RubyMacro, owner: string): string {
    const { macro, name, line } = row;
    const isHook = /^(validate|(before|after|around)_\w+)$/.test(macro);
    if (name === NON_LITERAL) return this.value(name, isHook ? "if" : "", line, []);
    if (macro === "include" || macro === "validates_with" || (isHook && isConstant(name))) {
      return this.constant(name, owner, line);
    }
    if (isHook) return JSON.stringify(`:${methodName(name)}`);
    if (macro === "delegate") return JSON.stringify(methodName(name));
    return JSON.stringify(COLUMN_NAMED.test(macro) ? name : snakeToCamel(name));
  }

  private macro(row: RubyMacro, owner: string, host: string, receiver: string): string {
    const { macro, line } = row;
    const isScoped = ASSOCIATION.test(macro) && Object.hasOwn(row.options, "scope");
    const { values, keys = [], class_name_or_coder: coder, ...options } = row.options;
    if (isScoped) delete options.scope;
    const name = this.nameFor(row, owner);
    const codeKeys = macro === "delegate" ? [...CODE_KEYS, "prefix"] : CODE_KEYS;
    const isAttached = /_attached$/.test(macro);
    const written = isAttached ? codeKeys.filter((k) => k !== "dependent") : codeKeys;
    const tail = Object.keys(options).length > 0 ? [this.object(options, line, written)] : [];
    const call = (args: string[]): string =>
      `${receiver}.${snakeToCamel(macro)}(${args.join(", ")});`;
    if (Object.hasOwn(AUGMENTED, macro) && !this.#imports.has(AUGMENTED[macro])) {
      this.#imports.set(AUGMENTED[macro], new Set());
    }
    if (macro === "include") {
      return `${this.use("include", "@blazetrails/activesupport")}(${host}, ${name});`;
    }
    if (macro === "delegate") {
      const delegate = this.use("delegate", "@blazetrails/activesupport");
      return `${delegate}.call(${[`${host}.prototype`, name, ...tail].join(", ")});`;
    }
    const block = this.callable(line);
    if (macro === "scope") return call([name, block]);
    if (macro === "validates_each") return call([`[${name}]`, block, ...tail]);
    const body = `() => { /* TODO ${this.rubyFile}:${line} */ }`;
    if (isAttached && row.block) return call([name, tail[0] ?? "{}", body]);
    if (ASSOCIATION.test(macro) && row.block) {
      return call([name, isScoped ? block : "null", tail[0] ?? "{}", body]);
    }
    const positional = [values, coder, ...[keys].flat()]
      .filter((v) => v !== undefined)
      .map((v) => this.value(v, "values", line, []));
    return call([name, ...(isScoped ? [block] : []), ...positional, ...tail]);
  }

  private macros(owner: string, host: string, isTyped: boolean): string[] {
    const rows = this.info.models?.[owner] ?? [];
    const isPlain = isTyped || rows.every((r) => ["include", "delegate"].includes(r.macro));
    const receiver = isPlain ? host : `(${host} as unknown as typeof ${this.typeOfBase()})`;
    return rows.map((row) => this.macro(row, owner, host, receiver));
  }

  private typeOfBase(): string {
    return this.use("type Base", "@blazetrails/activerecord").slice("type ".length);
  }

  private named(methods: readonly RubyMethod[], reserved = /^$/): [string, RubyMethod][] {
    const siblings = new Map(methods.map((m) => [m.name, m]));
    const found = new Map<string, RubyMethod>();
    for (const m of siblings.values()) {
      const accepted = candidatesFor(m);
      const name = (rubyMethodToTs(m.name, new Set(siblings.keys())) ?? []).find(
        (c) => accepted.includes(c) && !found.has(c) && !reserved.test(c),
      );
      if (name !== undefined) found.set(name, m);
    }
    return [...found];
  }

  private members(methods: readonly RubyMethod[], prefix: string, end: string, isDerived = false) {
    return this.named(methods).map(([name, { line }]) => {
      const isConstructor = name === "constructor" && prefix === "";
      const lead = isConstructor && isDerived ? "super();\n    " : "";
      const signature = `${prefix}${name}(..._args: unknown[])${isConstructor ? "" : ": never"}`;
      return `  ${signature} {\n    ${lead}${this.raise(line)}\n  }${end}`;
    });
  }

  private functions(methods: readonly RubyMethod[]): string[] {
    return this.named(methods, RESERVED).map(([name, { line }]) => {
      const todo = `// TODO ${this.rubyFile}:${line}: ${name} is already exported`;
      if (this.#functions.has(name)) return todo;
      this.#functions.add(name);
      return `export function ${name}(..._args: unknown[]): never {\n  ${this.raise(line)}\n}`;
    });
  }

  private methodsOf(owner: string, singleton: boolean): RubyMethod[] {
    const { methods } = this.info;
    return methods.filter((m) => m.owner === owner && m.singleton === singleton && !m.scope);
  }

  private classFor(name: string, { superclass, abstract, line }: RubyOwner): string {
    let parent = "";
    if (superclass !== null) {
      parent = isConstant(superclass)
        ? ` extends ${this.constant(superclass, name, line)}`
        : ` /* TODO < ${superclass.replaceAll("*/", "* /")} */`;
    }
    const macros = this.macros(name, "this", parent.startsWith(" extends"));
    if (abstract) {
      macros.unshift(
        abstract === "primary" ? "this.primaryAbstractClass();" : "this.abstractClass = true;",
      );
    }
    const body = macros.map((m) => `\n    ${m}`).join("");
    const members = [
      ...(macros.length > 0 ? [`  static {${body}\n  }`] : []),
      ...this.members(this.methodsOf(name, true), "static ", ""),
      ...this.members(this.methodsOf(name, false), "", "", parent.startsWith(" extends")),
    ];
    return `export class ${this.#names.get(name)}${parent} ${braced(members)}`;
  }

  private moduleFor(name: string): string {
    const singletons = this.methodsOf(name, true);
    const extended = singletons.filter((m) => m.class_method);
    const isExtended = this.named(extended).length > 0;
    const statics = `${this.#own.has("ClassMethods") ? this.#names.get(name) : ""}ClassMethods`;
    if (isExtended) this.#own.add(statics);
    const macros = this.macros(name, "base", true);
    if (isExtended) {
      macros.unshift(`${this.use("extend", "@blazetrails/activesupport")}(base, ${statics});`);
    }
    const members = this.members(this.methodsOf(name, false), "", ",");
    if (macros.length > 0) {
      const hook = this.use("included", "@blazetrails/activesupport");
      const body = `{\n    ${macros.join("\n    ")}\n  }`;
      members.unshift(`  [${hook}](base: typeof ${this.typeOfBase()}): void ${body},`);
    }
    const define = this.use("defineModule", "@blazetrails/activesupport");
    return [
      ...(isExtended
        ? [`export const ${statics} = ${braced(this.members(extended, "", ","))};`]
        : []),
      ...this.functions(singletons.filter((m) => !m.class_method)),
      `export const ${this.#names.get(name)} = ${define}(${braced(members)});`,
    ].join("\n\n");
  }
}

function testFile({ owners = {}, tests }: RubyFile): string {
  const title = Object.keys(owners).map(shortName).at(-1) ?? "";
  const todos = tests.map(({ name }) => `  it.todo(${JSON.stringify(name)});\n`).join("");
  return `import { describe, it } from "vitest";\n\ndescribe("${title}", () => {\n${todos}});\n`;
}

export function isLeftOut(
  rubyFile: string,
  levels: ResolvedLevels,
  level = levelOf(rubyFile, levels),
  item?: string,
): boolean {
  if (disabledFor(rubyFile, level, levels)) return true;
  return levels[level].exclude.some(
    (e) =>
      e.path !== undefined &&
      (e.item === undefined || e.item === item) &&
      isPathMatch(e.path, rubyFile),
  );
}

async function readGems(rubyRoot: string): Promise<Lockfile["gems"]> {
  const lock = File.join(rubyRoot, "Gemfile.lock");
  return parseLockfile((await File.isFileAsync(lock)) ? await File.readAsync(lock) : "").gems;
}

export async function scaffoldMigrations(
  app: App,
  rubyFiles: Readonly<Record<string, RubyFile>>,
): Promise<Record<string, string>> {
  const { rubyRoot, levels } = app;
  const { databases } = rubyFiles[DATABASE_YML] ?? {};
  const written = (await missingMigrations(app, databases)).filter(({ rubyFile }) => {
    const level = schemaLevelOf(rubyFile, levels, databases);
    return !isLeftOut(rubyFile, levels, level, File.basename(rubyFile));
  });
  if (written.length === 0) return {};
  const sources = await Promise.all(
    written.map(async ({ rubyFile }) => {
      const source = await File.readAsync(File.join(rubyRoot, rubyFile));
      return [rubyFile, ["migration", source]] as const;
    }),
  );
  const parsed = await parseRuby(levels, Object.fromEntries(sources));
  const gems = await readGems(rubyRoot);
  return Object.fromEntries(
    written.map(({ rubyFile, tsFile }) => [
      tsFile,
      renderMigration(rubyFile, parsed[rubyFile].migration, gems),
    ]),
  );
}

export async function scaffoldFiles(
  app: App,
  rubyFiles: Readonly<Record<string, RubyFile>>,
): Promise<Record<string, string>> {
  const { rubyRoot, tsRoot, levels } = app;
  const isPresent = (file: string) => File.isExistAsync(File.join(tsRoot, file));
  const files: Record<string, string> = {};
  const planned: string[] = [];
  const code: Record<string, RubyFile> = {};
  for (const [rubyFile, info] of Object.entries(rubyFiles)) {
    const role = roleOf(rubyFile, levels);
    if (role === "schema" || role === "config") continue;
    if (info.schema !== undefined || info.databases !== undefined) continue;
    const isTest = role === "tests";
    const targets = isTest ? rubyTestFileToTs(rubyFile) : [rubyFileToTs(rubyFile)];
    const isPorted = (await Promise.all(targets.map(isPresent))).some(Boolean);
    if (!isPorted && isLeftOut(rubyFile, levels)) continue;
    if (!isTest) code[rubyFile] = info;
    if (isPorted) continue;
    if (isTest && info.tests.length > 0) files[targets[0]] = testFile(info);
    if (!isTest && ownersOf(info).length + info.methods.length > 0) planned.push(rubyFile);
  }
  const homes = homesOf(code);
  for (const rubyFile of planned) {
    files[rubyFileToTs(rubyFile)] = new ScaffoldedFile(rubyFile, code[rubyFile], homes).render();
  }
  const { databases } = rubyFiles[DATABASE_YML] ?? {};
  const gems = await readGems(rubyRoot);
  for (const [rubyFile, { schema }] of Object.entries(rubyFiles)) {
    if (!schema || isLeftOut(rubyFile, levels, schemaLevelOf(rubyFile, levels, databases)))
      continue;
    const targets = schemaTsFiles(app, rubyFile, databases);
    if ((await Promise.all(targets.map(isPresent))).some(Boolean)) continue;
    files[targets[0]] = renderSchema(schema, gems, rubyFile);
  }
  return files;
}

export async function scaffold(app: App, args: readonly string[]): Promise<number> {
  if (args.length > 0) throw new ParityError(`unknown argument ${args[0]}`);
  if (!(await File.isDirectoryAsync(app.rubyRoot))) {
    throw new ParityError(`the Rails app ${app.rubyRoot} is not a directory`);
  }
  const rubyFiles = await extractRuby(app);
  const files = {
    ...(await scaffoldFiles(app, rubyFiles)),
    ...(await scaffoldMigrations(app, rubyFiles)),
  };
  for (const [file, source] of Object.entries(files)) {
    const target = File.join(app.tsRoot, file);
    await getFs().mkdir?.(File.dirname(target), { recursive: true });
    await File.writeAsync(target, source);
    console.log(`wrote ${file}`);
  }
  console.log(`${app.name}: ${Object.keys(files).length} file(s) scaffolded`);
  return 0;
}
