import * as ts from "typescript-5";
import type { FileResult, ItemResult, RubyFile } from "./app-compare.js";
import { unwrap } from "./controllers.js";
import { rubyFileToTs, snakeToCamel } from "./conventions.js";
import { ExtractCache } from "./extract-cache.js";
import type { App } from "./load-config.js";
import { NON_LITERAL, camelizeKeys, compareOptions, literal, printed, untagged } from "./models.js";
import { Resolver, type RailsManifest } from "./readiness.js";
import { FRAMEWORK_DEFAULTS } from "./rails-version.js";
import { File } from "./sibling.js";

export interface TsSetting {
  name: string;
  value: unknown;
}

export interface RubySetting extends TsSetting {
  line: number;
}

const APPENDS = ["push", "unshift"];

export function tsSettings(source: string, file: string): TsSetting[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.ESNext, false);
  const found: TsSetting[] = [];
  let paths = new Map<string, string[] | null>();

  const pathOf = (expression: ts.Expression): string[] | null => {
    const node = unwrap(expression);
    if (ts.isIdentifier(node)) return paths.get(node.text) ?? null;
    if (!ts.isPropertyAccessExpression(node)) return null;
    const { name, expression: receiver } = node;
    if (name.text === "config" && /(^this|^app|[aA]pplication)$/.test(receiver.getText(sf)))
      return [];
    const path = pathOf(receiver);
    return path && [...path, name.text];
  };

  const add = (path: string[] | null, value: unknown): void => {
    if (path && path.length > 0) found.push({ name: path.join("."), value: value ?? null });
  };

  const visit = (node: ts.Node): void => {
    if (ts.isMethodDeclaration(node) || ts.isConstructorDeclaration(node)) return;
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      paths.set(node.name.text, pathOf(node.initializer));
    }
    if (ts.isBinaryExpression(node)) {
      const { kind } = node.operatorToken;
      const { EqualsToken, FirstAssignment, LastAssignment } = ts.SyntaxKind;
      const isKeyed = ts.isElementAccessExpression(node.left);
      const path = pathOf(isKeyed ? node.left.expression : node.left);
      if (kind === EqualsToken && !isKeyed) add(path, literal(node.right));
      else if (kind >= FirstAssignment && kind <= LastAssignment) add(path, NON_LITERAL);
    }
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const { name, expression: receiver } = node.expression;
      const setter = /^set([A-Z])(\w*)$/.exec(name.text);
      const path = setter && pathOf(receiver);
      if (APPENDS.includes(name.text)) add(pathOf(receiver), NON_LITERAL);
      if (path && node.arguments[0]) {
        add([...path, setter[1].toLowerCase() + setter[2]], literal(node.arguments[0]));
      }
    }
    const saved = paths;
    if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) {
      paths = new Map(saved);
      for (const { name } of node.parameters) if (ts.isIdentifier(name)) paths.delete(name.text);
    }
    ts.forEachChild(node, visit);
    paths = saved;
  };
  visit(sf);
  return found;
}

function unportedMethod(resolver: Resolver, setting: string): string | undefined {
  const path = setting.split(".");
  if (path.length > 2) return undefined;
  const module = path[0].replace(/(?:^|_)([a-z])/g, (_, c: string) => c.toUpperCase());
  const owners = [
    { name: "Rails::Application::Configuration", side: "instance" },
    { name: module, side: "class" },
    { name: `${module}::Base`, side: "class" },
  ] as const;
  for (const owner of path.length === 1 ? owners.slice(0, 1) : owners.slice(1)) {
    const found = resolver.find(owner, `${path.at(-1)}=`);
    if (found?.method) {
      const [at, status] = found.method;
      return status === "unported" ? `port of ${found.api} (${at})` : undefined;
    }
  }
  return undefined;
}

export function compareSettingLists(
  ruby: readonly RubySetting[],
  port: readonly TsSetting[],
  unportedOf: (setting: string) => string | undefined = () => undefined,
): Pick<FileResult, "items" | "extra"> {
  const left = new Set(port);
  const claimed = new Map<RubySetting, ReturnType<typeof compareOptions>>();
  for (const isExact of [true, false]) {
    for (const setting of ruby.filter((s) => !claimed.has(s))) {
      const name = setting.name.split(".").map((part) => snakeToCamel(part));
      for (const ported of left) {
        if (ported.name !== name.join(".")) continue;
        const mine = camelizeKeys({ value: setting.value });
        const compared = compareOptions("", mine, { value: ported.value });
        if (isExact && compared.mismatched.length > 0) continue;
        claimed.set(setting, compared);
        left.delete(ported);
        break;
      }
    }
  }
  const items = ruby.map((setting): ItemResult => {
    const { name, value, line } = setting;
    const label = `config.${name} = ${printed(value)}`;
    const item = { name: label, line, kind: "setting", setting: name } as const;
    const compared = claimed.get(setting);
    if (!compared) {
      const blocked = unportedOf(name);
      return blocked ? { ...item, status: "blocked", blocked } : { ...item, status: "missing" };
    }
    const { mismatched, presenceOnly } = compared;
    return {
      ...item,
      status: mismatched.length === 0 ? "matched" : "mismatched",
      ...(mismatched.length === 0
        ? {}
        : { detail: mismatched.map(({ key, detail }) => `${key}: ${detail}`).join("; ") }),
      ...(presenceOnly.length === 0 ? {} : { presenceOnly }),
    };
  });
  return { items, extra: [...left].map((s) => `config.${s.name} = ${printed(s.value)}`) };
}

export async function compareSettings(
  app: Pick<App, "tsRoot">,
  rubyFiles: Record<string, RubyFile>,
  cache: ExtractCache = new ExtractCache(),
  rails?: RailsManifest["entities"],
): Promise<FileResult[]> {
  const resolver = rails && new Resolver(rails, {});
  const results: FileResult[] = [];
  for (const [rubyFile, { settings }] of Object.entries(rubyFiles)) {
    if (settings === undefined || FRAMEWORK_DEFAULTS.test(rubyFile)) continue;
    const tsFile = rubyFileToTs(rubyFile);
    const file = File.join(app.tsRoot, tsFile);
    const isPorted = await File.isFileAsync(file);
    let port: TsSetting[] = [];
    if (isPorted) {
      const read = { [tsFile]: await File.readAsync(file) };
      const parse = () => ({ [tsFile]: tsSettings(read[tsFile], tsFile) });
      port = (await cache.fetch("settings", read, parse))[tsFile];
    }
    const unportedOf = resolver && ((setting: string) => unportedMethod(resolver, setting));
    const { items, extra } = compareSettingLists(untagged(settings), port, unportedOf);
    if (/(^|\/)config\/initializers\//.test(rubyFile)) {
      const status = isPorted ? "matched" : "missing";
      items.unshift({ name: File.basename(rubyFile), line: 1, kind: "initializer", status });
    }
    if (items.length === 0 && extra.length === 0) continue;
    results.push({ rubyFile, tsFile: isPorted ? tsFile : null, surface: "api", items, extra });
  }
  return results;
}
