import * as ts from "typescript-5";
import {
  candidatesFor,
  extractRuby,
  parseRuby,
  rubyTestFileToTs,
  type RubyField,
  type RubyFile,
  type MachineStatement,
  type RubyMacro,
  type RubyMethod,
  type RubyMixin,
  type RubyOwner,
  type RubyParam,
  type RubyType,
} from "./app-compare.js";
import { plain, rubyFileToTs, rubyMethodToTs, snakeToCamel } from "./conventions.js";
import { DATABASE_YML, schemaLevelOf } from "./databases.js";
import { loadGemRegistry, parseLockfile, type Lockfile } from "./deps.js";
import { inheritedMembers, overrideKey } from "./inherited-members.js";
import type { InheritedMember, Override, RefusedSignature, Setter } from "./inherited-members.js";
import { disabledFor, isPathMatch, levelOf, roleOf, type ResolvedLevels } from "./levels.js";
import { jsRegexp } from "./js-regexp.js";
import type { App } from "./load-config.js";
import { CODE_KEYS, LAMBDA, NON_LITERAL } from "./models.js";
import { ParityError } from "./parity-error.js";
import { keyOf, renderMigration, renderSchema } from "./scaffold-schema.js";
import { APPLICATION, printRails } from "./rails-version.js";
import { isOptions, missingMigrations, schemaTsFiles } from "./schema.js";
import { File, getFs, getPath } from "./sibling.js";
import { exportedNames, seatOf, staticClasses } from "./static-classes.js";
import type { RakeTask } from "./tasks.js";

export const CORE_ERRORS = (
  "ArgumentError ClosedQueueError EOFError EncodingError Exception FiberError " +
  "FloatDomainError FrozenError IOError IndexError Interrupt KeyError LoadError " +
  "LocalJumpError NameError NoMethodError NotImplementedError RangeError RuntimeError " +
  "ScriptError SignalException StandardError StopIteration SyntaxError " +
  "SystemCallError SystemExit SystemStackError ThreadError TypeError " +
  "UncaughtThrowError ZeroDivisionError Math::DomainError Encoding::ConverterNotFoundError " +
  "Encoding::InvalidByteSequenceError Encoding::UndefinedConversionError"
).split(" ");

export const ERRNOS = (
  "E2BIG EACCES EADDRNOTAVAIL EAGAIN EALREADY EBADF ECHILD ECONNABORTED ECONNREFUSED ECONNRESET EDOM " +
  "EEXIST EFAULT EHOSTUNREACH EINTR EINVAL EIO EISDIR ELIBBAD ELOOP EMFILE ENAMETOOLONG " +
  "ENETUNREACH ENFILE ENOENT ENOEXEC ENOMEM ENOTDIR ENOTSOCK ENOTTY EPERM EPIPE ESPIPE ESRCH ETIMEDOUT " +
  "ETXTBSY"
).split(" ");

const COMPAT = "@blazetrails/ruby-compat";

const AASM = "@blazetrails/aasm";

const NESTED_ERRORS: Readonly<Record<string, string>> = {
  [COMPAT]:
    "IPAddr::AddressFamilyError IPAddr::Error IPAddr::InvalidAddressError " +
    "IPAddr::InvalidPrefixError JSON::GeneratorError JSON::JSONError JSON::NestingError " +
    "JSON::ParserError Net::OpenTimeout Net::ProtoAuthError Net::ProtoCommandError " +
    "Net::ProtoFatalError Net::ProtoRetriableError Net::ProtoServerError Net::ProtoSyntaxError " +
    "Net::ProtoUnknownError Net::ProtocolError Net::ReadTimeout Net::WriteTimeout " +
    "OpenSSL::ASN1::ASN1Error OpenSSL::BNError OpenSSL::Cipher::CipherError OpenSSL::ConfigError " +
    "OpenSSL::HMACError OpenSSL::KDF::KDFError OpenSSL::OpenSSLError " +
    "OpenSSL::PKCS12::PKCS12Error OpenSSL::PKey::ECError OpenSSL::PKey::PKeyError OpenSSL::PKey::RSAError OpenSSL::SSL::SSLError " +
    "OpenSSL::X509::CRLError OpenSSL::X509::CertificateError OpenSSL::X509::ExtensionError " +
    "OpenSSL::X509::NameError OpenSSL::X509::StoreError OpenURI::HTTPError OpenURI::HTTPRedirect " +
    "OpenURI::TooManyRedirects OptionParser::AmbiguousOption OptionParser::InvalidArgument " +
    "OptionParser::InvalidOption OptionParser::MissingArgument OptionParser::NeedlessArgument " +
    "OptionParser::ParseError PStore::Error Resolv::ResolvError Resolv::ResolvTimeout " +
    "Socket::ResolutionError SocketError Timeout::Error " +
    "Zlib::BufError Zlib::Error " +
    "Zlib::GzipFile::CRCError Zlib::GzipFile::Error Zlib::GzipFile::LengthError " +
    "Zlib::GzipFile::NoFooter",
  [`${COMPAT}/psych`]:
    "Psych::AliasesNotEnabled Psych::AnchorNotDefined Psych::BadAlias Psych::DisallowedClass " +
    "Psych::Exception Psych::SyntaxError",
  [`${COMPAT}/yaml`]:
    "YAML::AliasesNotEnabled YAML::AnchorNotDefined YAML::BadAlias YAML::DisallowedClass " +
    "YAML::Exception YAML::SyntaxError",
  [`${COMPAT}/tsort`]: "TSort::Cyclic",
};

const FLAT_ERRORS: Readonly<Record<string, string>> = {
  [COMPAT]: "URI::BadURIError URI::Error URI::InvalidComponentError URI::InvalidURIError",
  [`${COMPAT}/net/http`]: "Net::HTTPBadResponse Net::HTTPHeaderSyntaxError",
  [`${COMPAT}/net/http/exceptions`]:
    "Net::HTTPClientException Net::HTTPError Net::HTTPFatalError Net::HTTPRetriableError",
};

type Port = readonly [name: string, module: string];

const portsOf = (errors: Readonly<Record<string, string>>, written: (name: string) => string) =>
  Object.entries(errors).flatMap(([module, names]) =>
    names.split(" ").map((name): [string, Port] => [name, [written(name), module]]),
  );

export const STDLIB_ERRORS: Readonly<Record<string, Port>> = Object.fromEntries([
  ...portsOf(NESTED_ERRORS, (name) => name.replaceAll("::", ".")),
  ...portsOf(FLAT_ERRORS, (name) => name.split("::").at(-1)!),
]);

export const STDLIB_CLASSES: Readonly<Record<string, Port>> = {
  ...Object.fromEntries(
    (
      "Delegator Enumerator Enumerator::Lazy Hash IPAddr Logger Logger::Formatter Logger::LogDevice " +
      "Net::Protocol OptionParser Pathname Queue Range SimpleDelegator SizedQueue StringIO " +
      "StringScanner Thread"
    )
      .split(" ")
      .map((name) => [name, [name.replaceAll("::", "."), COMPAT]]),
  ),
  "Net::HTTP": ["HTTP", `${COMPAT}/net/http`],
};

const MIXINS: Readonly<Record<string, Port>> = {
  Comparable: ["Comparable", `${COMPAT}/comparable`],
  Enumerable: ["Enumerable", COMPAT],
  Singleton: ["Singleton", COMPAT],
};

const EXTERNAL: Readonly<Record<string, Port>> = {
  ...Object.fromEntries(
    [...CORE_ERRORS, ...ERRNOS.map((name) => `Errno::${name}`)].map((name) => {
      const written = name.replace("Encoding::", "").replace("Math::", "Math").replace("::", ".");
      return [name, [written, COMPAT] as const];
    }),
  ),
  ...STDLIB_ERRORS,
  ...STDLIB_CLASSES,
  ...MIXINS,
};

interface Ports {
  constants: Readonly<Record<string, Port>>;
  roots: ReadonlySet<string>;
  isGem(constant: string): boolean;
}

async function loadPorts(): Promise<Ports> {
  const file = File.join(import.meta.dirname, "ported-constants.json");
  const table = JSON.parse(await File.readAsync(file)) as Record<string, Record<string, string>>;
  const rows = Object.entries(table).flatMap(([name, constants]) =>
    Object.entries(constants).map(([constant, port]): [string, Port] => {
      const [subpath, written] = port.split("#");
      return [constant, [written, `${name}${subpath}`]];
    }),
  );
  const { ported } = await loadGemRegistry();
  const spaces = rows.map(([constant]) => constant.split("::")[0]);
  const gems = new Set([...spaces, ...Object.keys(ported)].map(plain));
  return {
    constants: { ...Object.fromEntries(rows), ...EXTERNAL },
    roots: new Set(rows.map(([, [, module]]) => module).filter((m) => Object.hasOwn(table, m))),
    isGem: (constant) => gems.has(plain(constant.split("::")[0])),
  };
}

const BASES = /^Acti(ve|on)\w+::(Channel::|Connection::)?(Base|API|CurrentAttributes)$/;

const takesNothing = (constant: string): boolean =>
  BASES.test(constant) ||
  (Object.hasOwn(EXTERNAL, constant) &&
    !Object.hasOwn(STDLIB_ERRORS, constant) &&
    (constant === "StringIO" || !Object.hasOwn(STDLIB_CLASSES, constant)) &&
    !/^(SystemExit|ZeroDivisionError)$/.test(constant));

const AUGMENTED: Readonly<Record<string, string>> = {
  has_one_attached: "@blazetrails/activestorage",
  has_many_attached: "@blazetrails/activestorage",
  has_rich_text: "@blazetrails/actiontext",
};

const COLUMN_NAMED =
  /^(enum|store|store_accessor|serialize|has_secure_(password|token)|validates.*|attribute|alias_attribute|normalizes|encrypts|attr_readonly)$/;

const JOINED =
  /^(delegate|validates.*|normalizes|encrypts|attr_readonly|accepts_nested_attributes_for)$/;

const HOSTS: readonly (readonly [macro: RegExp, host: string])[] = [
  [/_action$/, "ActionController::Base"],
  [/_(perform|enqueue)$/, "ActiveJob::Base"],
  [/_deliver$/, "ActionMailer::Base"],
  [/_(un)?subscribe$/, "ActionCable::Channel::Base"],
];

const ASSOCIATION = /^(has_(many|one|and_belongs_to_many)|belongs_to|delegated_type)$/;

const MACHINE_CALLBACK =
  /^((before|after|error|ensure)(_\w+)?|enter|exit|enum|guards?|if|unless|success|on_transition)$/;

const RESERVED =
  /^(break|case|catch|class|const|continue|debugger|default|delete|do|else|enum|export|extends|false|finally|for|function|if|implements|import|in|instanceof|interface|let|new|null|package|private|protected|public|return|static|super|switch|this|throw|true|try|typeof|var|void|while|with|yield|await|arguments|eval)$/;

const shortName = (constant: string): string => constant.split("::").at(-1)!;

const outerName = (constant: string): string => constant.split("::").slice(0, -1).join("::");

const isConstant = (name: string): boolean => /^(::)?[A-Z]\w*(::[A-Z]\w*)*$/.test(name);

const taskName = (name: string): string =>
  JSON.stringify(/^[\w:^-]+$/.test(name) ? name.replaceAll("_", "-") : name);

const methodName = (name: string): string => rubyMethodToTs(name)?.[0] ?? snakeToCamel(name);

const keysOf = (params: readonly RubyParam[] = [], kind = /^key(req)?$/): string[] =>
  params.filter((p) => kind.test(p.kind)).map((p) => snakeToCamel(p.name!));

function withInherited(own: string[], inherited: readonly string[]): string[] {
  const isShared = own.length === 0 || inherited.some((key) => own.includes(key));
  return isShared ? own : [...own, ...inherited];
}

function requiredWith(own: string[], inherited: readonly string[]): string[] {
  const shared = own.filter((key) => inherited.includes(key));
  return shared.length === inherited.length ? own : shared;
}

function arityOf(params: readonly RubyParam[] = []): { required: number; accepted: number } {
  const splat = params.findIndex((p) => p.kind === "rest");
  const fixed = splat === -1 ? params : params.slice(0, splat);
  const positional = fixed.filter((p) => p.kind === "req" || p.kind === "opt");
  const required = positional.map((p) => p.kind).lastIndexOf("req") + 1;
  if (splat !== -1) return { required, accepted: Infinity };
  const has = (kind: RegExp) => Number(params.some((p) => kind.test(p.kind)));
  return {
    required: has(/^keyreq$/) ? positional.length + 1 : required,
    accepted: positional.length + has(/^key/) + has(/^block$/),
  };
}

function slotsOf(params: readonly RubyParam[] = []): { options: number; block: number } {
  const has = (kind: RegExp) => params.some((p) => kind.test(p.kind));
  if (has(/^rest$/)) return { options: -1, block: -1 };
  const positional = params.filter((p) => p.kind === "req" || p.kind === "opt").length;
  return {
    options: has(/^key/) ? positional : -1,
    block: has(/^block$/) ? positional + Number(has(/^key/)) : -1,
  };
}

function braced(members: readonly string[]): string {
  return members.length > 0 ? `{\n${members.join("\n\n")}\n}` : "{}";
}

function ownersOf({ owners = {}, methods, models = {} }: RubyFile): [string, RubyOwner][] {
  return Object.entries(owners).filter(([owner, { superclass, abstract, ...own }]) => {
    if (own.isExtended || own.fields || own.values || own.mixins) return true;
    if (superclass !== null || abstract || (models[owner] ?? []).length > 0) return true;
    if (methods.some((m) => m.owner === owner)) return true;
    return !Object.keys(owners).some((other) => other.startsWith(`${owner}::`));
  });
}

type Statics = ReadonlySet<string>;

function exportNames(info: RubyFile, statics: Statics): Map<string, string> {
  const names = new Map<string, string>();
  const owners = ownersOf(info).map(([owner]) => owner);
  for (const owner of owners.filter((o) => !statics.has(o))) {
    const isTaken = [...names.values()].includes(shortName(owner));
    names.set(owner, isTaken ? owner.replaceAll("::", "") : shortName(owner));
  }
  for (const owner of owners.filter((o) => statics.has(o)).sort((a, b) => a.length - b.length)) {
    names.set(owner, `${names.get(outerName(owner))}.${shortName(owner)}`);
  }
  return names;
}

type Home = { file: string; name: string };

function homesOf(
  rubyFiles: Record<string, RubyFile>,
  namesOf: (info: RubyFile, file: string) => Iterable<[owner: string, name: string]>,
): Map<string, Home> {
  const homes = new Map<string, Home>();
  for (const [file, info] of Object.entries(rubyFiles)) {
    for (const [owner, name] of namesOf(info, file)) {
      const path = `/${owner.replaceAll("::", "/").toLowerCase()}.rb`;
      const isOwn = file.replaceAll("_", "").endsWith(path);
      if (!homes.has(owner) || isOwn) homes.set(owner, { file, name });
    }
  }
  return homes;
}

function homeOf(constant: string, from: string, homes: Map<string, Home>, isSuperclass = false) {
  const enclosing = from.split("::").slice(0, isSuperclass ? -1 : undefined);
  const nesting = constant.startsWith("::") ? [] : enclosing;
  return [...nesting.map((_, i) => nesting.slice(0, nesting.length - i)), []]
    .map((scope) => [...scope, constant.replace(/^::/, "")].join("::"))
    .filter((name) => name !== from)
    .flatMap((owner) => ({ owner, ...homes.get(owner) }))
    .find(({ file }) => file !== undefined);
}

class Ancestry {
  readonly statics = new Set<string>();
  readonly #homes: Map<string, Home>;

  constructor(private readonly code: Record<string, RubyFile>) {
    this.#homes = homesOf(code, ({ owners = {} }) => Object.keys(owners).map((o) => [o, o]));
    for (const { owners = {} } of Object.values(code)) {
      for (const [name, owner] of Object.entries(owners)) this.#inherit(name, owner);
    }
    for (const { owners = {} } of Object.values(code)) {
      for (const owner of Object.keys(owners)) {
        const parent = this.#ancestors(owner)[0];
        if (parent !== undefined) this.#owner(parent)!.isExtended = true;
        for (const other of this.#shadowed(owner)) {
          for (const name of [owner, other]) if (this.#isSeated(name)) this.statics.add(name);
        }
      }
    }
  }

  isLoose(owner: string): boolean {
    const ancestors = this.#ancestors(owner);
    if (this.#shadowed(owner).some((other) => !ancestors.includes(other))) return true;
    const [own, inherited] = [owner, ...ancestors].flatMap((name) => {
      const { methods } = this.code[this.#homes.get(name)!.file];
      const found = methods.find((m) => m.owner === name && m.name === "initialize");
      return found || name === owner ? [arityOf(found?.params)] : [];
    });
    return inherited !== undefined && own.required > inherited.accepted;
  }

  fieldsOf(owner: string): [owner: string, field: RubyField][] | null {
    const structs = this.#ancestors(owner).filter((name) => this.#owner(name)!.fields);
    const isBuilt = structs.every((name) => {
      const { methods } = this.code[this.#homes.get(name)!.file];
      return !methods.some((m) => m.owner === name && m.name === "initialize" && !m.singleton);
    });
    if (!isBuilt) return null;
    return structs.reverse().flatMap((name) => {
      return this.#owner(name)!.fields!.map((field): [string, RubyField] => [name, field]);
    });
  }

  #owner(name: string): RubyOwner | undefined {
    const home = this.#homes.get(name);
    return home && this.code[home.file].owners?.[name];
  }

  #inherit(name: string, owner: RubyOwner): void {
    const { superclass } = owner;
    if (superclass === null || !/^[A-Z]/.test(superclass) || !name.includes("::")) return;
    if (homeOf(superclass, name, this.#homes, true)?.owner.includes("::")) return;
    const nested = this.#ancestors(outerName(name)).map((outer) => `${outer}::${superclass}`);
    const inherited = nested.find((n) => this.#owner(n));
    if (inherited !== undefined) owner.superclass = `::${inherited}`;
  }

  #ancestors(owner: string): string[] {
    const found: string[] = [];
    for (let name = owner; ;) {
      const superclass = this.#owner(name)?.superclass;
      if (superclass == null || !isConstant(superclass)) return found;
      const home = homeOf(superclass, name, this.#homes, true);
      if (home === undefined || found.includes(home.owner)) return found;
      found.push((name = home.owner));
    }
  }

  #isClass(name: string): boolean {
    const owner = this.#owner(name);
    return owner?.class === true && owner.values === undefined;
  }

  #isSeated(name: string): boolean {
    const outer = outerName(name);
    const isTogether = this.#homes.get(outer)?.file === this.#homes.get(name)?.file;
    return isTogether && this.#isClass(outer);
  }

  #shadowed(owner: string): string[] {
    const outer = outerName(owner);
    if (outer === "" || !this.#isClass(owner)) return [];
    const nested = this.#ancestors(outer).map((name) => `${name}::${shortName(owner)}`);
    return nested.filter((name) => name !== owner && this.#isClass(name));
  }
}

interface MethodOverride extends Override {
  method: RubyMethod;
}

interface Inherited {
  members: Map<string, InheritedMember>;
  refused: readonly RefusedSignature<MethodOverride>[];
}

interface Form {
  isGetter: boolean;
  setter?: Setter | null;
  writer?: RubyMethod;
  described?: string;
  isRefusedWriter?: boolean;
  refusal?: string;
  isOnClass?: boolean;
  isLoose?: boolean;
}

class ScaffoldedFile {
  readonly #imports = new Map<string, Set<string>>();
  readonly #sources = new Map<string, string>();
  readonly #spaces = new Map<string, string>();
  readonly #nested = new Map<string, string[]>();
  readonly #unknown: string[] = [];
  readonly #own: Set<string>;
  readonly #names: Map<string, string>;
  readonly #waiting: Map<string, RubyOwner>;
  readonly #blocks: string[] = [];
  readonly #functions = new Set<string>();

  private readonly info: RubyFile;

  constructor(
    private readonly rubyFile: string,
    private readonly code: Readonly<Record<string, RubyFile>>,
    private readonly homes: Map<string, Home>,
    private readonly ancestry: Ancestry,
    private readonly overrides: Map<string, [RubyMethod, RubyMethod[]][]>,
    private readonly ports: Ports,
    private readonly inherited: Inherited,
    private readonly appMacros: object = {},
  ) {
    const info = (this.info = code[rubyFile]);
    this.#waiting = new Map(ownersOf(info));
    this.#names = exportNames(info, ancestry.statics);
    const functions = info.methods.filter((m) => m.singleton || m.owner === "");
    this.#own = new Set([...this.#names.values(), ...functions.map((m) => methodName(m.name))]);
  }

  render(): string {
    for (const [name] of this.#names) this.emit(name);
    this.#blocks.push(...this.functions(this.methodsOf("", false)));
    const tasks = (this.info.tasks ?? []).filter(({ name }) => name !== null);
    if (tasks.length > 0) this.#blocks.push(this.tasks(tasks).join("\n"));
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
    if (owner === undefined) return;
    const isStatic = this.ancestry.statics.has(name);
    const blocks = isStatic ? this.#nested.get(outerName(name)) : this.#blocks;
    if (blocks === undefined) return this.emit(outerName(name));
    this.#waiting.delete(name);
    if (isStatic) {
      const type = this.ancestry.isLoose(name) ? ": any" : "";
      const body = this.classBody(name, owner).replace(/\n(?=[^\n])/g, "\n  ");
      const note = this.classNote(name).replace(/^(?=.)/, "  ");
      blocks.push(`${note}  static ${shortName(name)}${type} = class${body};`);
    } else if (owner.values) blocks.push(this.enumFor(name, owner.values));
    else if (owner.class) {
      const body = this.classBody(name, owner);
      blocks.push(`${this.classNote(name)}export class ${this.#names.get(name)}${body}`);
    } else blocks.push(this.moduleFor(name));
  }

  private tasks(tasks: readonly RakeTask[], depth = 0): string[] {
    if (tasks.length === 0) return [];
    const [task] = tasks;
    const space = task.spaces[depth];
    if (space === undefined) return [...this.task(task), ...this.tasks(tasks.slice(1), depth)];
    const end = tasks.findIndex(({ spaces }) => spaces[depth] !== space);
    const within = tasks.slice(0, end === -1 ? undefined : end);
    const body = this.tasks(within, depth + 1).map((line) => `  ${line}`);
    const open = `${this.use("DSL", "@blazetrails/rake")}.namespace(${taskName(space!)}, () => {`;
    return [open, ...body, "});", ...this.tasks(tasks.slice(within.length), depth)];
  }

  private task({ line, task, multi, desc, ...given }: RakeTask): string[] {
    const dsl = this.use("DSL", "@blazetrails/rake");
    const todo = `// TODO ${this.rubyFile}:${line}:`;
    const lists = [given.args, given.prerequisites, given.order_only];
    const [args, needs, orderOnly] = lists.map((names) => names.filter((n) => n !== null));
    const listOf = (names: string[]) =>
      names.length === 1 ? taskName(names[0]) : `[${names.map(taskName).join(", ")}]`;
    const name = taskName(task!);
    const names =
      args.length > 0 ? `[${args.map((arg) => JSON.stringify(snakeToCamel(arg))).join(", ")}]` : "";
    const written = [name];
    if (needs.length + orderOnly.length > 0) {
      const needed = listOf(needs);
      const last = orderOnly.length > 0 ? `, orderOnly: ${listOf(orderOnly)}` : "";
      const pair = last.replace(/orderOnly: (.*)/, '["orderOnly", $1]');
      if (names) written.push(`new Map<unknown, unknown>([[${names}, ${needed}]${pair}])`);
      else written[0] = `{ ${keyOf(JSON.parse(name) as string)}: ${needed}${last} }`;
    } else if (names) written.push(names);
    if (given.block) {
      const block = this.use("block", "@blazetrails/ruby-compat/hash");
      written.push(`${block}(() => { ${this.raise(line)} })`);
    }
    return [
      ...(lists.flat().includes(null) ? [`${todo} an argument or prerequisite is no literal`] : []),
      ...(desc === false ? [`${todo} the description is no literal`] : []),
      ...(desc ? [`${dsl}.desc(${JSON.stringify(desc)});`] : []),
      `${dsl}.${multi ? "multitask" : "task"}(${written.join(", ")});`,
    ];
  }

  private includedPort = (name: string, owner: string): Port | undefined =>
    homeOf(name, owner, this.homes) ? undefined : this.portOf(name);

  private portOf(constant: string): Port | undefined {
    const external = constant.replace(/^::/, "");
    const { constants } = this.ports;
    return Object.hasOwn(constants, external) ? constants[external] : undefined;
  }

  private use(written: string, module: string): string {
    const name = written.replace(/^type /, "");
    const [root] = name.split(".");
    const names = this.#imports.get(module) ?? new Set<string>();
    this.#imports.set(module, names);
    if (!this.#own.has(root) && (this.#sources.get(root) ?? module) === module) {
      this.#sources.set(root, module);
      names.add(name === written ? root : `type ${root}`);
      return name;
    }
    let space = this.#spaces.get(module);
    if (space === undefined) {
      const words = module.replace(/^(@blazetrails|[./]+)\/|\.ts$/g, "").split(/\W/);
      space = words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join("");
      while (this.#own.has(space) || this.#sources.has(space)) space += "_";
      this.#spaces.set(module, space);
      this.#sources.set(space, `* ${module}`);
    }
    names.add(`* as ${space}`);
    return `${space}.${name}`;
  }

  private constant(constant: string, owner: string, line: number, isSuperclass = false): string {
    const home = homeOf(constant, owner, this.homes, isSuperclass);
    if (home?.file === this.rubyFile) {
      this.emit(home.owner);
      return home.name!;
    }
    if (home) return this.use(home.name!, this.pathTo(home.file!));
    const external = constant.replace(/^::/, "");
    const port = this.portOf(external);
    if (port) return this.use(...port);
    const name = this.#sources.has(shortName(constant)) || this.#own.has(shortName(constant));
    let local = name ? external.replaceAll("::", "") : shortName(constant);
    while (this.#own.has(local) || this.#sources.get(local)) local += "_";
    if (this.#sources.get(local) !== "") {
      this.#sources.set(local, "");
      const isGem = this.ports.isGem(external);
      const reason = isGem ? "is not exported by its port" : "has no known port";
      this.#unknown.push(
        `// TODO ${this.rubyFile}:${line}: ${external} ${reason}\ndeclare const ${local}: any;`,
      );
    }
    return local;
  }

  private pathTo(rubyFile: string): string {
    const from = `/${File.dirname(rubyFileToTs(this.rubyFile))}`;
    const path = getPath().relative!(from, `/${rubyFileToTs(rubyFile)}`);
    return path.startsWith(".") ? path : `./${path}`;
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
    if (isOptions(value) && "$regexp" in value) {
      const [source, options] = value.$regexp as [string, string];
      return jsRegexp(source, options) ?? this.value(NON_LITERAL, key, line, codeKeys);
    }
    if (isOptions(value) && "$range" in value) {
      const [first, last, isExclusive] = value.$range as [unknown, unknown, boolean];
      const ends = [first, last].map((end) => this.value(end, "", line, []));
      const range = this.use("Range", "@blazetrails/ruby-compat");
      return `new ${range}(${[...ends, ...(isExclusive ? ["true"] : [])].join(", ")})`;
    }
    if (Array.isArray(value)) {
      return `[${value.map((v) => this.value(v, key, line, codeKeys)).join(", ")}]`;
    }
    if (isOptions(value)) return this.object(value, line, key === "values" ? null : codeKeys);
    if (typeof value !== "string") return JSON.stringify(value);
    if (/^(message|too(Short|Long)|wrongLength)$/.test(key)) return JSON.stringify(value);
    const isMethod = /^:\w/.test(value) || key === "if" || key === "unless";
    if (key === "rejectIf") return JSON.stringify(methodName(value));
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

  private macro(rows: readonly RubyMacro[], owner: string, host: string, receiver: string) {
    const [row] = rows;
    const { macro, line } = row;
    const isScoped = ASSOCIATION.test(macro) && Object.hasOwn(row.options, "scope");
    const { values, keys = [], class_name_or_coder: coder, ...rest } = row.options;
    const { cast_type: castType, old_name: oldName, ...options } = rest;
    if (isScoped) delete options.scope;
    const names = rows.map((r) => this.nameFor(r, owner));
    const name = names.join(", ");
    const codeKeys = macro === "delegate" ? [...CODE_KEYS, "prefix"] : CODE_KEYS;
    const isAttached = /_attached$/.test(macro);
    const written = isAttached ? codeKeys.filter((k) => k !== "dependent") : codeKeys;
    const tail = Object.keys(options).length > 0 ? [this.object(options, line, written)] : [];
    const to = Object.hasOwn(this.appMacros, macro)
      ? `(${host} as unknown as { ${snakeToCamel(macro)}(...args: unknown[]): void })`
      : receiver;
    const call = (args: string[]) => `${to}.${snakeToCamel(macro)}(${args.join(", ")});`;
    if (Object.hasOwn(AUGMENTED, macro) && !this.#imports.has(AUGMENTED[macro])) {
      this.#imports.set(AUGMENTED[macro], new Set());
    }
    if (macro === "include") {
      const [, module = ""] = this.includedPort(row.name, owner) ?? [];
      const root = module.split("/").slice(0, 2).join("/");
      if (this.ports.roots.has(root)) this.#imports.set(root, this.#imports.get(root) ?? new Set());
      const isDeferred = module !== "" && host !== "this";
      const mixin = this.use(isDeferred ? "Concern" : "include", "@blazetrails/activesupport");
      if (!isDeferred) return `${mixin}(${host}, ${name});`;
      return `${mixin}.appendFeatures.call(${name} as object, ${host} as object);`;
    }
    if (macro === "delegate") {
      const delegate = this.use("delegate", "@blazetrails/activesupport");
      return `${delegate}.call(${[`${host}.prototype`, name, ...tail].join(", ")});`;
    }
    const block = this.callable(line);
    if (macro === "scope") return call([name, block]);
    if (macro === "validates_each") return call([`[${name}]`, block, ...tail]);
    if (macro === "generates_token_for") {
      return call([name, tail[0] ?? "{}", ...(row.block ? [block] : [])]);
    }
    const body = `() => { /* TODO ${this.rubyFile}:${line} */ }`;
    if (isAttached && row.block) return call([name, tail[0] ?? "{}", body]);
    if (ASSOCIATION.test(macro) && row.block) {
      return call([name, isScoped ? block : "null", tail[0] ?? "{}", body]);
    }
    const positional = [values, coder, castType, oldName, ...[keys].flat()]
      .filter((v) => v !== undefined)
      .map((v) => this.value(v, "values", line, []));
    return call([name, ...(isScoped ? [block] : []), ...positional, ...tail]);
  }

  private macros(
    rows: readonly RubyMacro[],
    owner: string,
    host: string,
    isTyped: boolean,
  ): string[] {
    const isPlain = isTyped || rows.every((r) => ["include", "delegate", "aasm"].includes(r.macro));
    const receiver = isPlain ? host : `(${host} as unknown as typeof ${this.typeOfBase([])})`;
    const calls: RubyMacro[][] = [];
    for (const row of rows) {
      if (row.joined) calls.at(-1)!.push(row);
      else calls.push([row]);
    }
    return calls.flatMap((call) => {
      const [{ macro, statements }] = call;
      if (statements) return [this.machine(call[0], owner)];
      if (JOINED.test(macro)) return [this.macro(call, owner, host, receiver)];
      const names = macro === "include" ? [...call].reverse() : call;
      return names.map((row) => this.macro([row], owner, host, receiver));
    });
  }

  private machine(row: RubyMacro, owner: string): string {
    const { name, constant, options, line, statements = [] } = row;
    const named = constant === undefined ? name : { $constant: constant };
    const isClass = this.info.owners?.[owner]?.class === true;
    const host = isClass ? "this" : `(this as unknown as ${this.use("type AASMClass", AASM)})`;
    const args = [
      ...(name === "default" ? [] : [this.machineValue(named, "", line, owner)]),
      ...this.machineOptions(options, line, owner),
      ...(statements.length > 0 ? [this.machineBlock(statements, "aasm", owner)] : []),
    ];
    return `${host}.aasm(${args.join(", ")});`;
  }

  private machineBlock(
    statements: readonly MachineStatement[],
    receiver: string,
    owner: string,
  ): string {
    const lines = statements.map((statement) => {
      if (statement.call === null) {
        return `// TODO ${this.rubyFile}:${statement.line}: ${statement.source}`;
      }
      const { call, args, options, line, block, statements: nested } = statement;
      const nestedIn = call === "event" ? "event" : "transition";
      const given = this.machineOptions(options, line, owner);
      const written = [
        ...args.map((arg) => this.machineValue(arg, call, line, owner)),
        ...(call === "transitions" && block && given.length === 0 ? ["{}"] : given),
        ...(nested && block ? [this.machineBlock(nested, nestedIn, owner)] : []),
        ...(nested === undefined && block && call !== "state" ? [this.callable(line)] : []),
      ];
      return `${receiver}.${snakeToCamel(call)}(${written.join(", ")});`;
    });
    return `(${receiver}) => {\n  ${lines.join("\n").replaceAll("\n", "\n  ")}\n}`;
  }

  private machineOptions(options: Record<string, unknown>, line: number, owner: string): string[] {
    const entries = Object.entries(options).map(([name, value]) => {
      const written = this.machineValue(value, name, line, owner);
      return name === "**"
        ? `...(${written} as object)`
        : `${keyOf(snakeToCamel(name))}: ${written}`;
    });
    return entries.length > 0 ? [`{ ${entries.join(", ")} }`] : [];
  }

  private machineValue(value: unknown, key: string, line: number, owner: string): string {
    const isCallback = MACHINE_CALLBACK.test(key);
    if (Array.isArray(value)) {
      return `[${value.map((v) => this.machineValue(v, key, line, owner)).join(", ")}]`;
    }
    if (isOptions(value) && "$constant" in value) {
      return this.constant(String(value.$constant), owner, line);
    }
    if (isCallback && value === NON_LITERAL) return this.callable(line);
    if (typeof value !== "string" || value === NON_LITERAL || value === LAMBDA) {
      return this.value(value, "", line, []);
    }
    return JSON.stringify(isCallback ? methodName(value) : value);
  }

  private mixin({ macro, names, line, source }: RubyMixin, owner: string): string[] {
    if (source !== undefined) return [`// TODO ${this.rubyFile}:${line}: ${source}`];
    return [...names].reverse().map((name) => {
      if (!isConstant(name)) return `// TODO ${this.rubyFile}:${line}: ${macro} ${name}`;
      if (macro === "include") {
        return this.macro([{ macro, name, options: {}, line }], owner, "this", "this");
      }
      const module = this.constant(name, owner, line);
      return `${this.use("extend", "@blazetrails/activesupport")}(this, ${module});`;
    });
  }

  private typeOfBase(rows: readonly RubyMacro[]): string {
    const host = HOSTS.find(([macro]) => rows.some((row) => macro.test(row.macro)))?.[1];
    const [name, module] = this.portOf(host ?? "ActiveRecord::Base")!;
    return this.use(`type ${name}`, module);
  }

  overridden(method: RubyMethod, info = this.info): RubyMethod[] {
    const found: RubyMethod[] = [];
    if (method.owner === "" || (method.name === "initialize" && !method.singleton)) return found;
    const seen: string[] = [];
    let { owner } = method;
    while (!seen.includes(owner)) {
      seen.push(owner);
      const superclass = info.owners?.[owner]?.superclass;
      if (superclass == null || !isConstant(superclass)) break;
      const home = homeOf(superclass, owner, this.homes, true);
      if (home === undefined) break;
      [owner, info] = [home.owner, this.code[home.file!]];
      const siblings = this.methodsOf(owner, method.singleton, info);
      found.push(...siblings.filter((m) => m.name === method.name).slice(-1));
    }
    return found;
  }

  ownOverrides(): MethodOverride[] {
    return this.info.methods.flatMap((method) => {
      const port = this.portedSuperclass(method.owner, this.info);
      if (port === undefined || method.scope || method.name === "initialize") return [];
      const names = candidatesFor(method).filter((name) => /^[A-Za-z]\w*$/.test(name));
      const { base } = port;
      const parameters = this.parameters(method);
      const looseParameters = this.parameters(method, true);
      return names.map((name) => {
        return { method, base, isStatic: method.singleton, name, parameters, looseParameters };
      });
    });
  }

  private portedSuperclass(owner: string, info: RubyFile) {
    for (const seen = new Set<string>(); !seen.has(owner);) {
      seen.add(owner);
      const superclass = info.owners?.[owner]?.superclass;
      if (superclass == null || !isConstant(superclass)) return undefined;
      const home = homeOf(superclass, owner, this.homes, true);
      if (home === undefined) {
        const base = this.portOf(superclass);
        return base && { base, constant: superclass.replace(/^::/, "") };
      }
      [owner, info] = [home.owner, this.code[home.file!]];
    }
    return undefined;
  }

  private formOf(method: RubyMethod, name: string, info = this.info): Form {
    const isMethod = { isGetter: false };
    const port = this.portedSuperclass(method.owner, info);
    if (port === undefined || name === "constructor") return isMethod;
    const { base, constant } = port;
    const member = this.inherited.members.get(
      overrideKey({ base, isStatic: method.singleton, name }),
    );
    if (member === undefined) return isMethod;
    if (method.name.endsWith("=")) return { isGetter: false, isRefusedWriter: true };
    const isAction = member.isController && method.action === true && !method.singleton;
    const isCalled = member.isCallable || isAction || (method.params ?? []).length > 0;
    const siblings = this.methodsOf(method.owner, method.singleton, info);
    const writer = siblings.filter((m) => m.name === `${method.name}=`).at(-1);
    const isPaired = writer?.params?.map((p) => p.kind).join() === "req";
    const [above] = this.overridden(method, info);
    if (above) {
      const { file } = this.homes.get(above.owner)!;
      const form = this.formOf(above, name, this.code[file]);
      if (!form.isGetter) return isMethod;
      const setter = form.writer || form.setter ? "super" : null;
      if (!isCalled) return { isGetter: true, setter, writer: isPaired ? writer : undefined };
      const refusal = `${name} is an accessor of ${above.owner}`;
      return { isGetter: false, refusal, isOnClass: method.singleton };
    }
    const kind = member.isAccessor ? "an accessor" : "a property";
    const described = `${name} is ${member.isPrivate ? "private in" : `${kind} of`} ${constant}`;
    const isGetter =
      !isCalled && !member.isPrivate && !(method.singleton && member.isGetterRefused);
    const isRefused = isGetter ? member.isGetterRefused : member.isMethodRefused;
    return {
      isGetter,
      described,
      refusal: isRefused ? described : undefined,
      isOnClass: method.singleton || member.isPrivate,
      setter: member.setter,
      writer: isPaired ? writer : undefined,
    };
  }

  private writtenForm(method: RubyMethod, name: string): Form {
    const form = this.formOf(method, name);
    if (form.isGetter || form.refusal) return form;
    const isWritten = (other: string) =>
      form.isRefusedWriter ? other.startsWith("set") : other === name;
    const signature = this.inherited.refused.find(
      ({ override }) => override.method === method && isWritten(override.name),
    );
    if (signature === undefined) return form;
    const { constant } = this.portedSuperclass(method.owner, this.info)!;
    const isRefused = signature.isLooseRefused && this.overridden(method).length === 0;
    const refusal = isRefused ? `${name} has another signature in ${constant}` : undefined;
    return { ...form, isLoose: !signature.isLooseRefused, refusal, isOnClass: method.singleton };
  }

  private forwarding(name: string, { setter, described }: Form): string {
    const note = setter === "refusedSuper" ? `    // @ts-expect-error ${described}\n` : "";
    return `${note}    super.${name} = value;`;
  }

  private classNote(owner: string): string {
    const refusals = [true, false].flatMap((isStatic) =>
      this.named(this.methodsOf(owner, isStatic)).flatMap(([name, method]) => {
        const { refusal, isOnClass } = this.writtenForm(method, name);
        return refusal && isOnClass ? [refusal] : [];
      }),
    );
    return refusals.length > 0 ? `// @ts-expect-error ${refusals.join(", ")}\n` : "";
  }

  private hasOverride(method: RubyMethod, test: (override: RubyMethod) => boolean): boolean {
    const overrides = this.overrides.get(method.name) ?? [];
    return overrides.some(([m, overridden]) => overridden.includes(method) && test(m));
  }

  private isOutgrown(method: RubyMethod): boolean {
    const { accepted } = arityOf(method.params);
    return this.hasOverride(method, (m) => arityOf(m.params).required > accepted);
  }

  private isBlockAtOptions(method: RubyMethod): boolean {
    const { block } = slotsOf(method.params);
    const isAtOptions = ({ params }: RubyMethod) => slotsOf(params).options === block;
    if (block === -1) return false;
    return this.overridden(method).some(isAtOptions) || this.hasOverride(method, isAtOptions);
  }

  private inheritedKeywords(method: RubyMethod): { keys: string[]; required: string[] } {
    const none = { keys: [] as string[], required: [] as string[] };
    return this.overridden(method).reduceRight(
      ({ keys, required }, { params }) => ({
        keys: withInherited(keysOf(params), keys),
        required: requiredWith(keysOf(params, /^keyreq$/), required),
      }),
      none,
    );
  }

  private parameters(method: RubyMethod, isLoose = false): string {
    const { params = [], line } = method;
    const typed = (type: string): string => (isLoose ? "any" : type);
    const seen = new Set<string>();
    const local = (name: string | null, fallback: string): string => {
      let written = snakeToCamel(name ?? fallback);
      while (RESERVED.test(written) || seen.has(written)) written += "_";
      seen.add(written);
      return written;
    };
    const positional = ({ kind, name, names, default: value }: RubyParam): string => {
      if (names) {
        const pattern = `[${names.map((n) => local(n, "arg")).join(", ")}]`;
        return `${pattern}: ${typed("unknown[]")}${isLoose ? " = []" : ""}`;
      }
      const isOptional = isLoose && kind === "req";
      const written = `${local(name, "arg")}${isOptional ? "?" : ""}: ${typed("unknown")}`;
      return kind === "opt" ? `${written} = ${this.value(value, "", line, [])}` : written;
    };
    const splat = params.findIndex((p) => p.kind === "rest");
    const end = splat === -1 ? params.length : splat;
    const isKeyword = (p: RubyParam) => /^key/.test(p.kind);
    const isPositional = (p: RubyParam) => p.kind === "req" || p.kind === "opt";
    const list = params.slice(0, end).filter(isPositional).map(positional);
    const rest =
      splat === -1 ? null : `...${local(params[splat].name, "args")}: ${typed("unknown")}[]`;
    const last = params
      .slice(end + 1)
      .filter(isPositional)
      .map(positional);
    const inherited = this.inheritedKeywords(method);
    const required = requiredWith(keysOf(params, /^keyreq$/), inherited.required);
    const keywords = params.filter(isKeyword).map(({ kind, name, default: value }) => {
      const key = snakeToCamel(name ?? "options");
      const bound = local(name, "options");
      if (kind === "keyrest") return { bound: `...${bound}`, type: "[key: string]: unknown" };
      const binding = key === bound ? key : `${key}: ${bound}`;
      const isRequired = required.includes(key);
      if (kind === "keyreq") {
        return { bound: binding, type: `${key}${isRequired ? "" : "?"}: unknown` };
      }
      const written = this.value(value, "", line, []);
      return { bound: `${binding} = ${written}`, type: `${key}?: unknown` };
    });
    if (keywords.length > 0) {
      const isNeeded = !isLoose && params.some((p) => p.kind === "keyreq");
      const bound = keywords.map((k) => k.bound).join(", ");
      const own = keysOf(params);
      const added = withInherited(own, inherited.keys).slice(own.length);
      const types = [...keywords.map((k) => k.type), ...added.map((key) => `${key}?: unknown`)];
      const type = typed(`{ ${types.join("; ")} }`);
      last.push(`{ ${bound} }: ${type}${isNeeded ? "" : " = {}"}`);
    }
    const block = params.find((p) => p.kind === "block");
    if (block) {
      const type = "(...args: unknown[]) => unknown";
      const written = this.isBlockAtOptions(method) ? `(${type}) | object` : type;
      last.push(`${local(block.name, "block")}?: ${typed(written)}`);
    }
    if (rest === null) {
      const added = this.isOutgrown(method)
        ? [`...${local("_rest", "_rest")}: ${typed("unknown")}[]`]
        : [];
      return [...list, ...last, ...added].join(", ");
    }
    const left = last.length > 0 ? ` /* ${last.join(", ").replaceAll("*/", "* /")} */` : "";
    return [...list, `${rest}${left}`].join(", ");
  }

  private named(methods: readonly RubyMethod[], reserved = /^$/): [string, RubyMethod][] {
    const siblings = new Map(methods.map((m) => [m.name, m]));
    const names = new Set(siblings.keys());
    names.delete("initialize");
    const found = new Map<string, RubyMethod>();
    for (const m of siblings.values()) {
      const accepted = candidatesFor(m);
      const name = (rubyMethodToTs(m.name, names) ?? []).find(
        (c) =>
          accepted.includes(c) &&
          !found.has(c) &&
          !reserved.test(c) &&
          !(c === "constructor" && (m.singleton || m.name === "new")),
      );
      if (name !== undefined) found.set(name, m);
    }
    return [...found];
  }

  private members(methods: readonly RubyMethod[], prefix: string, end: string, superCall = "") {
    const named = this.named(methods);
    const isTaken = (name: string): boolean => named.some(([own]) => own === name);
    const paired = new Set<RubyMethod>();
    const members = named.map(([name, method]) => {
      const isConstructor = name === "constructor" && prefix === "";
      const lead = isConstructor && superCall !== "" ? `${superCall}\n    ` : "";
      const type = isConstructor ? "" : ": never";
      const body = (line: number) => `{\n    ${lead}${this.raise(line)}\n  }${end}`;
      const form = this.writtenForm(method, name);
      const { isGetter, isRefusedWriter, refusal, isOnClass, writer } = form;
      const note = refusal && !isOnClass ? `  // @ts-expect-error ${refusal}\n` : "";
      if (!isGetter) {
        const setter = candidatesFor(method).find((c) => c.startsWith("set") && !isTaken(c));
        const written = (isRefusedWriter && setter) || name;
        const signature = `${prefix}${written}(${this.parameters(method, form.isLoose)})${type}`;
        return { method, text: `${note}  ${signature} ${body(method.line)}` };
      }
      const getter = `${note}  ${prefix}get ${name}()${type} ${body(method.line)}`;
      if (writer === undefined) {
        const forward = `  ${prefix}set ${name}(value: any) {\n${this.forwarding(name, form)}\n  }${end}`;
        return { method, text: form.setter ? `${getter}\n\n${forward}` : getter };
      }
      paired.add(writer);
      const signature = `${prefix}set ${name}(${this.parameters(writer)})`;
      return { method, text: `${getter}\n\n  ${signature} ${body(writer.line)}` };
    });
    return members.filter(({ method }) => !paired.has(method)).map(({ text }) => text);
  }

  private functions(methods: readonly RubyMethod[]): string[] {
    return this.named(methods, RESERVED).map(([name, method]) => {
      const { line } = method;
      const todo = `// TODO ${this.rubyFile}:${line}: ${name} is already exported`;
      if (this.#functions.has(name)) return todo;
      this.#functions.add(name);
      return `export function ${name}(${this.parameters(method)}): never {\n  ${this.raise(line)}\n}`;
    });
  }

  private methodsOf(owner: string, singleton: boolean, { methods } = this.info): RubyMethod[] {
    return methods.filter((m) => m.owner === owner && m.singleton === singleton && !m.scope);
  }

  private typeOf(type: RubyType, owner: string): string {
    if (type === null || typeof type === "string") return type ?? "unknown";
    if ("array" in type) {
      const element = this.typeOf(type.array, owner);
      return element.includes(" | ") ? `(${element})[]` : `${element}[]`;
    }
    if ("hash" in type) {
      const [key, value] = type.hash.map((t) => this.typeOf(t, owner));
      return `Record<${key === "number" ? key : "string"}, ${value ?? "unknown"}>`;
    }
    if ("any" in type) {
      const types = new Set(type.any.map((t) => this.typeOf(t, owner)));
      return types.has("unknown") ? "unknown" : [...types].join(" | ");
    }
    const home = homeOf(type.const, `${owner}::_`, this.homes);
    if (!home || !this.code[home.file!].owners?.[home.owner]?.class) return "unknown";
    const { file, name } = home as Home;
    const written = file === this.rubyFile ? name : this.use(`type ${name}`, this.pathTo(file));
    return name.includes(".") ? `InstanceType<typeof ${written}>` : written;
  }

  private struct(owner: string, given: readonly RubyField[], superCall: string): string[] {
    const methods = this.named(this.methodsOf(owner, false)).map(([name]) => name);
    const isBuilt = !methods.includes("constructor");
    const written = (key: string, field: RubyField, from = owner) => {
      const { type, line, readonly } = field;
      const isNilable = type !== null && typeof type === "object" && "any" in type;
      const isNull = isNilable && type.any.includes("null");
      const value = Object.hasOwn(field, "default") ? field.default : isNull ? null : undefined;
      const read = this.typeOf(type, from);
      const typed = value === null && !isNull && read !== "unknown" ? `${read} | null` : read;
      const seat = methods.includes(key) ? `_${key}` : key;
      const bound = RESERVED.test(key) ? `${key}_` : key;
      const initial = value === undefined ? "" : ` = ${this.value(value, "values", line, [])}`;
      return {
        isOptional: value !== undefined,
        type: `${key}${value === undefined ? "" : "?"}: ${typed}`,
        declared: `  ${readonly ? "readonly " : ""}${seat}${isBuilt ? "" : "!"}: ${typed};`,
        passed: `${key}${bound === key ? "" : `: ${bound}`}`,
        bound: `${key}${bound === key ? "" : `: ${bound}`}${from === owner ? initial : ""}`,
        assigned: `    this.${seat} = ${bound};\n`,
      };
    };
    const own = new Map(given.map((f) => [snakeToCamel(f.name), f]));
    const fields = [...own].map(([key, field]) => written(key, field));
    if (fields.length === 0) return [];
    const declared = fields.map((f) => f.declared).join("\n");
    if (!isBuilt) return [declared];
    const above = superCall === "" ? [] : this.ancestry.fieldsOf(owner);
    const [{ line }] = given;
    const todo = `  // TODO ${this.rubyFile}:${line}: a superclass has its own initialize: pass its fields to super\n`;
    const lead = above === null ? todo : "";
    const inherited = new Map(
      (above ?? []).map(([from, field]) => {
        const key = snakeToCamel(field.name);
        return [key, written(key, own.get(key) ?? field, own.has(key) ? owner : from)];
      }),
    );
    const passed = [...inherited.values()].map((f) => f.passed);
    const params = [...inherited].flatMap(([key, f]) => (own.has(key) ? [] : [f])).concat(fields);
    const pattern = `{ ${params.map((f) => f.bound).join(", ")} }`;
    const type = `{ ${params.map((f) => f.type).join("; ")} }`;
    const initial = params.every((f) => f.isOptional) ? " = {}" : "";
    const parent = passed.length > 0 ? `super({ ${passed.join(", ")} });` : superCall;
    const assigned = (parent && `    ${parent}\n`) + fields.map((f) => f.assigned).join("");
    return [declared, `${lead}  constructor(${pattern}: ${type}${initial}) {\n${assigned}  }`];
  }

  private enumFor(owner: string, values: NonNullable<RubyOwner["values"]>): string {
    const name = this.#names.get(owner)!;
    const written = values.map(({ name: key, value, line }) =>
      value === NON_LITERAL
        ? `  get ${key}(): never {\n    ${this.raise(line)}\n  },`
        : `  ${key}: ${JSON.stringify(value)},`,
    );
    const instance = this.methodsOf(owner, false).filter((m) => m.name !== "initialize");
    const methods = this.members(instance, "", ",");
    const listed = values.map(({ name: key }) => JSON.stringify(key)).join(" | ") || "never";
    const keys = methods.length > 0 ? listed : `keyof typeof ${name}`;
    const entries = [...(written.length > 0 ? [written.join("\n")] : []), ...methods];
    return [
      ...this.functions(this.methodsOf(owner, true)),
      `export const ${name} = ${braced(entries)} as const;`,
      `export type ${name} = (typeof ${name})[${keys}];`,
    ].join("\n\n");
  }

  private classBody(name: string, owner: RubyOwner): string {
    const { superclass, abstract, line, fields, mixins = [] } = owner;
    const nested: string[] = [];
    this.#nested.set(name, nested);
    let parent = "";
    let superCall = "";
    if (superclass !== null && isConstant(superclass)) {
      const base = this.constant(superclass, name, line, true);
      const isHome = homeOf(superclass, name, this.homes, true) !== undefined;
      const external = superclass.replace(/^::/, "");
      const isGeneric = external === "Hash" && this.portOf(external) && !isHome;
      parent = ` extends ${base}${isGeneric ? "<any, any>" : ""}`;
      const isLoose = isHome || (this.portOf(external) && !takesNothing(external));
      superCall = isLoose
        ? `super(...([] as unknown as ConstructorParameters<typeof ${base}>));`
        : "super();";
    } else if (superclass !== null) {
      parent = ` /* TODO < ${superclass.replaceAll("*/", "* /")} */`;
    }
    const rows = this.info.models?.[name] ?? [];
    const macros = [
      ...mixins.flatMap((mixin) => this.mixin(mixin, name)),
      ...this.macros(rows, name, "this", superCall !== ""),
    ];
    if (abstract) {
      macros.unshift(
        abstract === "primary" ? "this.primaryAbstractClass();" : "this.abstractClass = true;",
      );
    }
    const body = macros.map((m) => `\n${m}`.replaceAll("\n", "\n    ")).join("");
    for (const own of this.#names.keys()) {
      if (this.ancestry.statics.has(own) && outerName(own) === name) this.emit(own);
    }
    const machine = this.info.machines?.[name] && this.use("type AASMClass", AASM);
    const members = [
      ...nested,
      ...(machine ? [`  declare static aasm: ${machine}["aasm"];`] : []),
      ...(macros.length > 0 ? [`  static {${body}\n  }`] : []),
      ...this.struct(name, fields ?? [], superCall),
      ...this.members(this.methodsOf(name, true), "static ", ""),
      ...this.members(this.methodsOf(name, false), "", "", superCall),
    ];
    return `${parent} ${braced(members)}`;
  }

  private moduleFor(name: string): string {
    const singletons = this.methodsOf(name, true);
    const extended = singletons.filter((m) => m.class_method);
    const isExtended = this.named(extended).length > 0;
    const statics = `${this.#own.has("ClassMethods") ? this.#names.get(name) : ""}ClassMethods`;
    if (isExtended) this.#own.add(statics);
    const rows = this.info.models?.[name] ?? [];
    const isDependency = (row: RubyMacro) => row.macro === "include" && !row.hook;
    const included = rows.filter((row) => !isDependency(row));
    const module = this.#names.get(name)!;
    const members = this.members(this.methodsOf(name, false), "", ",");
    const shorthand = statics === "ClassMethods" ? statics : `ClassMethods: ${statics}`;
    if (isExtended) members.unshift(`  ${shorthand},`);
    const mixins = this.macros(rows.filter(isDependency), name, module, true);
    const isPorted = rows.some((r) => r.macro === "include" && this.includedPort(r.name, name));
    if (this.info.owners?.[name]?.concern || included.length > 0 || isPorted) {
      const extend = this.use("extend", "@blazetrails/activesupport");
      const concern = `${extend}(${module}, ${this.use("Concern", "@blazetrails/activesupport")})`;
      const written = this.macros(included, name, "this", true);
      const body = written.map((m) => `\n${m}`.replaceAll("\n", "\n  "));
      const type = body.length > 0 && this.typeOfBase(rows);
      const block = `.included(null, function (this: typeof ${type}) {${body.join("")}\n})`;
      mixins.unshift(`${concern}${type ? block : ""};`);
    }
    const define = this.use("defineModule", "@blazetrails/activesupport");
    return [
      ...(isExtended
        ? [`export const ${statics} = ${braced(this.members(extended, "", ","))};`]
        : []),
      ...this.functions(singletons.filter((m) => !m.class_method)),
      `export const ${module} = ${define}(${braced(members)});`,
      ...(mixins.length > 0 ? [mixins.join("\n")] : []),
    ].join("\n\n");
  }
}

export function testPaths({ tests }: RubyFile): string[][] {
  return tests.map(({ name, path = [name] }) => path);
}

function testFile(info: RubyFile): string {
  return `import { describe, it } from "vitest";\n\n${specTodos(testPaths(info))}`;
}

function specTodos(paths: readonly (readonly string[])[], indent = ""): string {
  if (paths.length === 0) return "";
  const [[first, ...rest]] = paths;
  const title = JSON.stringify(first);
  if (rest.length === 0) {
    return `${indent}it.todo(${title});\n${specTodos(paths.slice(1), indent)}`;
  }
  const end = paths.findIndex((path) => path.length === 1 || path[0] !== first);
  const group = end === -1 ? paths : paths.slice(0, end);
  const inner = group.map((path) => path.slice(1));
  const body = specTodos(inner, `${indent}  `);
  const after = specTodos(paths.slice(group.length), indent);
  return `${indent}describe(${title}, () => {\n${body}${indent}});\n${after}`;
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

async function portedNames(
  { tsRoot }: Pick<App, "tsRoot">,
  rubyFile: string,
  info: RubyFile,
): Promise<Map<string, string>> {
  const names = exportNames(info, new Set());
  const nested = [...names].filter(([owner]) => owner.includes("::"));
  if (nested.length === 0) return names;
  const tsFile = rubyFileToTs(rubyFile);
  const source = await File.readAsync(File.join(tsRoot, tsFile));
  const sf = ts.createSourceFile(tsFile, source, ts.ScriptTarget.ESNext, false);
  const exported = exportedNames(sf);
  const seats = [...staticClasses(sf).keys()];
  for (const [owner, name] of nested) {
    const whole = [name, owner.replaceAll("::", "")].find((n) => exported.includes(n));
    const seat = seatOf(owner, [...names.keys()], exported, seats)?.replaceAll("::", ".");
    names.set(owner, whole ?? seat ?? name);
  }
  return names;
}

export async function scaffoldFiles(
  app: App,
  rubyFiles: Readonly<Record<string, RubyFile>>,
): Promise<Record<string, string>> {
  const { rubyRoot, tsRoot, levels } = app;
  const isPresent = (file: string) => File.isExistAsync(File.join(tsRoot, file));
  const files: Record<string, string> = {};
  let planned: string[] = [];
  const ported: string[] = [];
  const code: Record<string, RubyFile> = {};
  for (const [rubyFile, info] of Object.entries(rubyFiles)) {
    const role = roleOf(rubyFile, levels);
    if (role === "schema" || role === "config") continue;
    if (info.schema !== undefined || info.databases !== undefined) continue;
    const isTest = role === "tests";
    const targets = isTest ? rubyTestFileToTs(rubyFile, rubyFiles) : [rubyFileToTs(rubyFile)];
    const isPorted = (await Promise.all(targets.map(isPresent))).some(Boolean);
    if (!isPorted && isLeftOut(rubyFile, levels)) continue;
    if (!isTest) {
      const models = { ...info.models, ...info.concerns };
      for (const [owner, machines] of Object.entries(info.machines ?? {})) {
        const rows = (models[owner] ?? []).filter((row) => row.macro !== "aasm");
        models[owner] = [...rows, ...machines];
      }
      code[rubyFile] = { ...info, models, owners: structuredClone(info.owners) };
      (isPorted ? ported : planned).push(rubyFile);
    }
    if (isPorted) continue;
    if (isTest && info.tests.length > 0) files[targets[0]] = testFile(info);
  }
  const ancestry = new Ancestry(code);
  planned = planned.filter((f) => {
    const { methods, tasks = [] } = code[f];
    return ownersOf(code[f]).length + methods.length > 0 || tasks.some((t) => t.name !== null);
  });
  const names = new Map<string, Map<string, string>>();
  for (const file of planned.length > 0 ? ported : []) {
    names.set(file, await portedNames(app, file, code[file]));
  }
  const homes = homesOf(code, (info, file) => {
    return names.get(file) ?? exportNames(info, ancestry.statics);
  });
  const overrides = new Map<string, [RubyMethod, RubyMethod[]][]>();
  const ports = await loadPorts();
  const { macros } = levels.models;
  const inherited: Inherited = { members: new Map(), refused: [] };
  const stubOf = (rubyFile: string) =>
    new ScaffoldedFile(rubyFile, code, homes, ancestry, overrides, ports, inherited, macros);
  const stubs = planned.map(stubOf);
  for (const info of stubs.length > 0 ? Object.values(code) : []) {
    for (const method of info.methods) {
      const row: [RubyMethod, RubyMethod[]] = [method, stubs[0].overridden(method, info)];
      if (row[1].length > 0)
        overrides.set(method.name, [...(overrides.get(method.name) ?? []), row]);
    }
  }
  const overriding = planned.flatMap((rubyFile) => stubOf(rubyFile).ownOverrides());
  Object.assign(inherited, inheritedMembers(tsRoot, overriding));
  for (const [i, rubyFile] of planned.entries()) files[rubyFileToTs(rubyFile)] = stubs[i].render();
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

export async function writeFiles(root: string, files: Readonly<Record<string, string>>) {
  for (const [file, source] of Object.entries(files)) {
    const target = File.join(root, file);
    await getFs().mkdir?.(File.dirname(target), { recursive: true });
    await File.writeAsync(target, source);
    console.log(`wrote ${file}`);
  }
}

export async function scaffold(app: App, args: readonly string[]): Promise<number> {
  if (args.length > 0) throw new ParityError(`unknown argument ${args[0]}`);
  if (!(await File.isDirectoryAsync(app.rubyRoot))) {
    throw new ParityError(`the Rails app ${app.rubyRoot} is not a directory`);
  }
  const rubyFiles = await extractRuby(app);
  await printRails(app, rubyFiles[APPLICATION]);
  const files = {
    ...(await scaffoldFiles(app, rubyFiles)),
    ...(await scaffoldMigrations(app, rubyFiles)),
  };
  await writeFiles(app.tsRoot, files);
  console.log(`${app.name}: ${Object.keys(files).length} file(s) scaffolded`);
  return 0;
}
