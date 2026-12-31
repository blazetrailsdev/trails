/**
 * The framework constant table's derivation (RFC 0213 § "Framework
 * constants"): each package's `src/` is walked with `Loader#ls`, and a class's
 * Ruby path is read off the tree by `Loader#cpath_expected_at`, whose segments
 * come from `cname_for` over an `Inflector`. A package's root namespace is its
 * `PACKAGE_LAYOUTS` row, and the loader is `Registry.loaderForPackage`'s.
 * Rails' framework gems are not Zeitwerk managed, so a layout cannot give every
 * path: `class-paths.ts` pairs each class through `rails-api.json`, and derives
 * one here only for a class no table holds yet.
 */
import * as path from "node:path";
import ts from "typescript-5";
import { Dir, File, getFs } from "@blazetrails/ruby-compat";
import { Inflector, NameError, Registry, type Loader } from "@blazetrails/zeitwerk";
import {
  RUBY_FILE_TS_OVERRIDES,
  TOKEN_RENAMES,
  TS_CLASS_RENAMES,
  rubyFileToTs,
} from "../conventions.js";
import { isExportedAsCallableClass } from "./callable-class.js";
import { DIR_TO_PACKAGES, ROOT_DIR, packageDirPath } from "./config.js";
import {
  contentFingerprint,
  hashParts,
  lockfileKeys,
  readShared,
  sharedCacheDir,
  writeShared,
} from "../shared-cache.js";

/** The `TS_CLASS_RENAMES` a Ruby path keeps: `Rails::Railtie` is `Rails::Trailtie`. */
export const BRAND_RENAMES = ["Railtie", "Railties", "GemfileEntry"];

export interface PackageLayout {
  /** The namespace `src/` stands for; absent where its directories are the roots. */
  root?: string;
  /** `src`-relative directories that add no namespace: the loader's `collapse` entries. */
  collapse?: string[];
  /** A second class in `foo.ts` is `Foo`'s sibling (`Arel::Nodes::Between`), not nested in it. */
  siblings?: boolean;
}

/** A package with no row has its directories for roots. */
export const PACKAGE_LAYOUTS: Record<string, PackageLayout> = {
  actioncable: { root: "ActionCable" },
  actionmailbox: { root: "ActionMailbox", siblings: true },
  actionpack: {
    collapse: [
      "action-controller/metal",
      "action-controller/controller/metal",
      "action-controller/api",
      "action-controller/controller/api",
      "action-dispatch/middleware",
      "action-dispatch/testing",
      "action-dispatch/http",
    ],
  },
  actionmailer: { root: "ActionMailer", siblings: true },
  actionview: { root: "ActionView", collapse: ["renderer"] },
  activejob: { root: "ActiveJob" },
  activemodel: { root: "ActiveModel", siblings: true },
  activerecord: {
    root: "ActiveRecord",
    collapse: ["connection-adapters/abstract", "relation"],
    siblings: true,
  },
  activestorage: { root: "ActiveStorage", siblings: true },
  activesupport: { root: "ActiveSupport", collapse: ["values"] },
  arel: { root: "Arel", siblings: true },
  "did-you-mean": { root: "DidYouMean", siblings: true },
  aasm: { root: "AASM", siblings: true },
  discard: { root: "Discard", siblings: true },
  kredis: { root: "Kredis" },
  "et-orbi": { root: "EtOrbi" },
  bcrypt: { root: "BCrypt", siblings: true },
  builder: { root: "Builder", siblings: true },
  chronic: { root: "Chronic", collapse: ["repeaters"], siblings: true },
  fugit: { root: "Fugit" },
  globalid: { root: "GlobalID" },
  hashie: { root: "Hashie", siblings: true },
  omniauth: { root: "OmniAuth", siblings: true },
  "omniauth-rails-csrf-protection": { root: "OmniAuth", siblings: true },
  "omniauth-openid": { root: "OmniAuth", collapse: ["omniauth"], siblings: true },
  "omniauth-openid-connect": { root: "OmniAuth", collapse: ["omniauth"], siblings: true },
  "omniauth-saml": { root: "OmniAuth", collapse: ["omniauth"], siblings: true },
  "omniauth-auth0": { root: "OmniAuth", collapse: ["omniauth"], siblings: true },
  "omniauth-gitlab": { root: "OmniAuth", collapse: ["omniauth"], siblings: true },
  "omniauth-entra-id": { root: "OmniAuth", collapse: ["omniauth"], siblings: true },
  "omniauth-google-oauth2": { root: "OmniAuth", collapse: ["omniauth"], siblings: true },
  "omniauth-oauth2": { root: "OmniAuth", collapse: ["omniauth"], siblings: true },
  "omniauth-facebook": { root: "OmniAuth", collapse: ["omniauth"], siblings: true },
  "omniauth-github": {
    root: "OmniAuth",
    collapse: ["omniauth", "omniauth-github"],
    siblings: true,
  },
  "rack-openid": { root: "Rack", siblings: true },
  oauth2: { root: "OAuth2", siblings: true },
  "snaky-hash": { root: "SnakyHash", siblings: true },
  "auth-sanitizer": { root: "OAuth2::AUTH_SANITIZER", siblings: true },
  lograge: { root: "Lograge", siblings: true },
  lines: { root: "Lines", siblings: true },
  "logstash-event": { root: "LogStash", siblings: true },
  "ember-cli-trails": { root: "EmberCli", siblings: true },
  "letter-opener": { root: "LetterOpener", siblings: true },
  "letter-opener-web": {
    root: "LetterOpenerWeb",
    collapse: ["app/controllers/letter-opener-web", "app/models/letter-opener-web"],
    siblings: true,
  },
  crass: { root: "Crass", siblings: true },
  i18n: { root: "I18n", siblings: true },
  listen: { root: "Listen" },
  mail: { root: "Mail", collapse: ["fields", "elements"] },
  marcel: { root: "Marcel", siblings: true },
  "mini-magick": { root: "MiniMagick", siblings: true },
  cbor: { root: "CBOR" },
  webauthn: { root: "WebAuthn", siblings: true },
  cose: { root: "COSE", siblings: true },
  "android-key-attestation": { root: "AndroidKeyAttestation", siblings: true },
  "tpm-key-attestation": { root: "TPM", siblings: true },
  "openssl-signature-algorithm": { root: "OpenSSL", siblings: true },
  msgpack: { root: "MessagePack" },
  "net-smtp": { root: "Net::SMTP" },
  rack: { root: "Rack" },
  "rack-cors": { root: "Rack", siblings: true },
  "rack-protection": { root: "Rack::Protection", siblings: true },
  "rack-attack": { root: "Rack", siblings: true },
  "rack-contrib": { root: "Rack", collapse: ["contrib"], siblings: true },
  csshttprequest: { siblings: true },
  "rack-timeout": { root: "Rack", siblings: true },
  redis: { root: "Redis" },
  "redis-client": { root: "RedisClient", siblings: true },
  dalli: { root: "Dalli", siblings: true },
  "rack-proxy": { root: "Rack", siblings: true },
  "rack-session": { root: "Rack::Session", siblings: true },
  "rack-test": { root: "Rack::Test", siblings: true },
  rackup: { root: "Rackup", siblings: true },
  rake: { root: "Rake", siblings: true },
  "solid-cable": { root: "SolidCable", siblings: true },
  "solid-cache": { root: "SolidCache", siblings: true },
  "solid-queue": { root: "SolidQueue" },
  thor: { root: "Thor", collapse: ["parser"], siblings: true },
  trailties: { root: "Rails", collapse: ["commands"] },
  "controller-testing": { root: "Rails::Controller::Testing", siblings: true },
  pundit: { root: "Pundit", siblings: true },
  rotp: { root: "ROTP", siblings: true },
  flipper: { root: "Flipper", collapse: ["generators/flipper"], siblings: true },
  "state-machines": { root: "StateMachines", siblings: true },
  "state-machines-activemodel": { root: "StateMachines", siblings: true },
  "state-machines-activerecord": { root: "StateMachines", siblings: true },
  "state-machines-audit-trail": { root: "StateMachines", siblings: true },
  "state-machines-diagram": { root: "StateMachines", siblings: true },
  "state-machines-graphviz": { root: "StateMachines", siblings: true },
  diagram: { root: "Diagrams", siblings: true },
  sanitize: { root: "Sanitize", siblings: true },
  responders: { root: "Responders", siblings: true },
  devise: { root: "Devise", collapse: ["generators/devise"], siblings: true },
  "devise-i18n": {
    root: "DeviseI18n",
    collapse: ["generators/devise/i18n"],
    siblings: true,
  },
  "trails-i18n": { siblings: true },
  "devise-invitable": {
    root: "DeviseInvitable",
    collapse: ["generators/devise-invitable"],
    siblings: true,
  },
  "devise-passwordless": {
    root: "Devise",
    collapse: ["app/controllers/devise", "app/mailers/devise", "generators/devise"],
    siblings: true,
  },
  "devise-security": {
    root: "DeviseSecurity",
    collapse: ["generators/devise-security", "validators"],
    siblings: true,
  },
  "devise-webauthn": {
    root: "Devise",
    collapse: ["app/controllers/devise", "generators/devise"],
    siblings: true,
  },
  "devise-two-factor": {
    root: "Devise",
    collapse: ["generators/devise-two-factor"],
    siblings: true,
  },
  "paper-trail": {
    root: "PaperTrail",
    collapse: [
      "generators/paper-trail",
      "generators/paper-trail/install",
      "generators/paper-trail/update-item-subtype",
      "frameworks/active-record/models/paper-trail",
      "frameworks/trails",
    ],
    siblings: true,
  },
  "strong-migrations": {
    root: "StrongMigrations",
    collapse: ["generators/strong-migrations"],
    siblings: true,
  },
  kaminari: {
    root: "Kaminari",
    collapse: ["generators/kaminari", "models", "activerecord", "actionview"],
    siblings: true,
  },
  inertia: {
    root: "InertiaRails",
    collapse: [
      "app",
      "app/channels",
      "app/channels/inertia-rails",
      "app/controllers",
      "app/controllers/inertia-rails",
      "app/jobs",
      "app/jobs/inertia-rails",
      "extensions",
    ],
    siblings: true,
  },
  warden: { root: "Warden", siblings: true },
  zeitwerk: { root: "Zeitwerk", siblings: true },
};

function srcRoot(dir: string): string {
  return File.join(packageDirPath(dir), "lib");
}

function fileInflections(dir: string): Record<string, string> {
  const plain = new Inflector();
  const rows = (DIR_TO_PACKAGES[dir] ?? [dir]).flatMap((pkg) =>
    Object.entries(RUBY_FILE_TS_OVERRIDES)
      .filter(([key]) => key.startsWith(`${pkg}:`))
      .map(([key, tsFile]) => [key.slice(pkg.length + 1), tsFile]),
  );
  const out: Record<string, string> = {};
  for (const [rubyFile, tsFile] of rows) {
    const folded = rows.filter(([, other]) => other === tsFile).length > 1;
    const unmoved = File.dirname(rubyFileToTs(rubyFile, undefined, false)) === File.dirname(tsFile);
    if (folded || !unmoved) continue;
    const basename = File.basename(tsFile, ".ts").replaceAll("-", "_");
    out[basename] = plain.camelize(File.basename(rubyFile, ".rb"), null);
  }
  return out;
}

const loaders = new Map<string, Promise<Loader>>();

function rootNamespace(root: string | undefined): object {
  if (root === undefined) return Object;
  const namespace = class {};
  Object.defineProperty(namespace, "name", { value: root });
  return namespace;
}

/**
 * Rails' template-engine generators live under `module Erb`
 * (`railties/lib/rails/generators/erb.rb`), not the `ERB` class, so trails'
 * `generators/tse` is `Tse` where every other `tse` basename is `TSE`.
 */
class GeneratorsInflector extends Inflector {
  override camelize(basename: string, abspath: string | null): string {
    if (
      basename === "tse" &&
      abspath !== null &&
      File.basename(File.dirname(abspath)) === "generators"
    ) {
      return "Tse";
    }
    return super.camelize(basename, abspath);
  }
}

async function buildLoader(dir: string): Promise<Loader> {
  const { root, collapse = [] } = PACKAGE_LAYOUTS[dir] ?? {};
  const packageFile = File.join(packageDirPath(dir), "package.json");
  const loader = await Registry.loaderForPackage(packageFile, {
    namespace: rootNamespace(root),
  });
  const inflector = new GeneratorsInflector();
  inflector.inflect({
    gem_version: "VERSION",
    fsm: "FSM",
    ...Object.fromEntries(
      Object.values(TOKEN_RENAMES)
        .filter((to) => to.toLowerCase() !== "trails")
        .map((to) => [to, to.toUpperCase()]),
    ),
    ...fileInflections(dir),
  });
  loader.inflector = inflector;
  const app = File.join(srcRoot(dir), "app");
  if (await File.isDirectoryAsync(app)) {
    for (const child of (await Dir.childrenAsync(app)).sort()) {
      for (const root of [File.join(app, child), File.join(app, child, "concerns")]) {
        if (await File.isDirectoryAsync(root)) await loader.pushDir(root, { namespace: Object });
      }
    }
  }
  if (collapse.length > 0) {
    await loader.collapse(...collapse.map((d) => File.join(srcRoot(dir), d)));
  }
  return loader;
}

function loaderFor(dir: string): Promise<Loader> {
  let loader = loaders.get(dir);
  if (loader === undefined) loaders.set(dir, (loader = buildLoader(dir)));
  return loader;
}

function rubyCname(short: string): string {
  const renamed = Object.entries(TS_CLASS_RENAMES).filter(
    ([ruby, ts]) => ts === short && !BRAND_RENAMES.includes(ruby),
  );
  if (renamed.length > 1) {
    throw new globalThis.Error(`TS_CLASS_RENAMES maps several Ruby names to ${short}`);
  }
  return renamed[0]?.[0] ?? short;
}

/**
 * The path `dir`'s layout gives the class `tsName` in `file`, relative to
 * `src/`, or null where `cname_for` refuses a segment (`encodings/7bit.ts`).
 * A dotted `tsName` keeps its owner.
 */
export async function derivedConstantPath(
  dir: string,
  file: string,
  tsName: string,
): Promise<string | null> {
  const loader = await loaderFor(dir);
  let cpath: string | null;
  try {
    cpath = await loader.cpathExpectedAt(File.join(srcRoot(dir), file));
  } catch (error) {
    if (error instanceof NameError) return null;
    throw error;
  }
  if (cpath === null) return null;
  const segments = cpath.split("::");
  if (File.basename(file) === "index.ts" && segments.length > 1) segments.pop();
  const [first, ...nested] = tsName.split(".").map(rubyCname);
  if (first !== segments.at(-1)) {
    if (PACKAGE_LAYOUTS[dir]?.siblings) segments.pop();
    segments.push(first);
  }
  return [...segments, ...nested].join("::");
}

/**
 * The constants an exported statement declares: a class, or a `const` holding
 * a plain-object module (`export const Utilities = { … }`) or a `Struct.new`
 * class (`export const PhraseListsStruct = Struct.new(…)`).
 */
function seatedNames(statement: ts.Statement): string[] {
  if (ts.isClassDeclaration(statement)) return statement.name ? [statement.name.text] : [];
  if (!ts.isVariableStatement(statement)) return [];
  if (!(statement.declarationList.flags & ts.NodeFlags.Const)) return [];
  return statement.declarationList.declarations.flatMap((decl) => {
    if (!ts.isIdentifier(decl.name) || !/^[A-Z][a-z]/.test(decl.name.text)) return [];
    const init = decl.initializer;
    const isModule =
      init !== undefined &&
      ts.isObjectLiteralExpression(ts.isSatisfiesExpression(init) ? init.expression : init);
    const isStruct =
      init !== undefined &&
      ts.isCallExpression(init) &&
      ts.isPropertyAccessExpression(init.expression) &&
      ts.isIdentifier(init.expression.expression) &&
      init.expression.expression.text === "Struct" &&
      init.expression.name.text === "new";
    return isModule || isStruct ? [decl.name.text] : [];
  });
}

function exportedSeats(abspath: string, source: string): string[] {
  const parsed = ts.createSourceFile(abspath, source, {
    languageVersion: ts.ScriptTarget.Latest,
    jsDocParsingMode: ts.JSDocParsingMode.ParseNone,
  });
  return parsed.statements.flatMap((statement) => {
    const modifiers = ts.canHaveModifiers(statement) ? ts.getModifiers(statement) : undefined;
    const exported = modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    const ambient = modifiers?.some((m) => m.kind === ts.SyntaxKind.DeclareKeyword);
    const callable =
      ts.isClassDeclaration(statement) && isExportedAsCallableClass(statement, parsed);
    return (!exported && !callable) || ambient ? [] : seatedNames(statement);
  });
}

const seatCache = (async () => {
  const dir = await sharedCacheDir(ROOT_DIR, process.env.PARITY_CACHE_DIR);
  if (dir === null || process.env.API_COMPARE_FORCE === "1") return null;
  const code = ["constant-table.ts", "callable-class.ts"].map((f) =>
    path.join(import.meta.dirname, f),
  );
  const lockfile = await lockfileKeys(ROOT_DIR);
  return {
    dir: path.join(dir, "constant-seats"),
    key: hashParts([
      lockfile.entryKey(await contentFingerprint(code, ROOT_DIR)),
      lockfile.importersKey(code.map((file) => path.relative(ROOT_DIR, file).replace(/\\/g, "/"))),
    ]),
  };
})();

const seatsByDir = new Map<string, Promise<Map<string, string[]>>>();

function packageSeats(dir: string): Promise<Map<string, string[]>> {
  let seats = seatsByDir.get(dir);
  if (seats === undefined) seatsByDir.set(dir, (seats = readPackageSeats(dir)));
  return seats;
}

async function readPackageSeats(dir: string): Promise<Map<string, string[]>> {
  const loader = await loaderFor(dir);
  const src = srcRoot(dir);
  const cache = await seatCache;
  const body = cache && (await readShared(cache.dir, dir, cache.key));
  const held = new Map(Object.entries(JSON.parse(body ?? "{}") as Record<string, string[]>));
  const current: Record<string, string[]> = {};
  const seats = new Map<string, string[]>();
  let parsed = false;
  const walk = async (subdir: string): Promise<void> => {
    await loader._fs.ls(subdir, {}, async (_basename, abspath, ftype) => {
      if (ftype === "directory") return walk(abspath);
      const source = await getFs().readFile(abspath, "utf8");
      const hash = hashParts([source]);
      let names = held.get(hash);
      if (names === undefined) {
        names = exportedSeats(abspath, source);
        parsed = true;
      }
      current[hash] = names;
      seats.set(abspath.slice(src.length + 1), names);
    });
  };
  for (const root of loader.dirs() as readonly string[]) await walk(root);
  if (cache && parsed) {
    await writeShared(cache.dir, dir, cache.key, JSON.stringify(current), File.basename(ROOT_DIR));
  }
  return seats;
}

/** Walks `dir`'s `src/` as the loader does, and answers each exported class's derived row. */
export async function walkConstants(dir: string): Promise<Map<string, string>> {
  const rows = new Map<string, string>();
  for (const [file, names] of await packageSeats(dir)) {
    for (const tsName of names) {
      const fqn = await derivedConstantPath(dir, file, tsName);
      if (fqn !== null) rows.set(`${file}::${tsName}`, fqn);
    }
  }
  return rows;
}
