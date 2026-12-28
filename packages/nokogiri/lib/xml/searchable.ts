import { aryJoin } from "@blazetrails/ruby-compat/array";

import type { Node } from "../html5/node.js";
import type { NodeSet } from "./node-set.js";
import { XML } from "../namespaces.js";
import { xpathFor } from "../css.js";
import { BuiltinsConfig, XPathVisitor } from "../css/xpath-visitor.js";
import { usesLibxml } from "../version/info.js";

export interface SearchableHost {
  readonly document: unknown;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  readonly _node: unknown;
  css(...args: unknown[]): NodeSet;
  xpath(...args: unknown[]): NodeSet;
  /** @internal */
  extractParams: typeof extractParams;
  /** @internal */
  cssInternal: typeof cssInternal;
  /** @internal */
  cssRulesToXpath: typeof cssRulesToXpath;
  /** @internal */
  xpathQueryFromCssRule: typeof xpathQueryFromCssRule;
  /** @internal */
  xpathInternal: typeof xpathInternal;
  /** @internal */
  xpathImpl: typeof xpathImpl;
}

export const LOOKS_LIKE_XPATH = /^(\.\/|\/|\.\.|\.$)/;

export function search(this: SearchableHost, ...args: unknown[]): NodeSet {
  const [paths, handler, ns, binds] = this.extractParams(args);

  const xpaths = [
    ...new Set(
      paths
        .map((path) => String(path))
        .map((path) => (LOOKS_LIKE_XPATH.test(path) ? path : this.xpathQueryFromCssRule(path, ns))),
    ),
  ];

  return this.xpath(...[...xpaths, ns, handler, binds].filter((x) => x != null));
}

export function at(
  this: SearchableHost & { search(...args: unknown[]): NodeSet },
  ...args: unknown[]
): Node | null {
  return this.search(...args).first();
}

export function css(this: SearchableHost, ...args: unknown[]): NodeSet {
  const [rules, handler, ns] = this.extractParams(args);

  return this.cssInternal(this, rules, handler, ns);
}

export function atCss(this: SearchableHost, ...args: unknown[]): Node | null {
  return this.css(...args).first();
}

export function xpath(this: SearchableHost, ...args: unknown[]): NodeSet {
  const [paths, handler, ns, binds] = this.extractParams(args);

  return this.xpathInternal(this, paths, handler, ns, binds ?? null);
}

export function atXpath(this: SearchableHost, ...args: unknown[]): Node | null {
  return this.xpath(...args).first();
}

export function greaterThan(this: SearchableHost, selector: string): NodeSet {
  const ns =
    (this.document as { root?: { namespaces?: Record<string, string> } | null }).root?.namespaces ??
    {};
  return this.xpath(xpathFor(selector, { prefix: "./", ns })[0]);
}

/** @internal */
export function extractParams(
  this: SearchableHost,
  params: unknown[],
): [string[], unknown, Record<string, string>, Record<string, unknown> | undefined] {
  const handler = params.find(
    (param) => param != null && typeof param !== "string" && !isHash(param),
  );
  if (handler !== undefined) params = params.filter((param) => param !== handler);

  const hashes: unknown[] = [];
  while (isHash(params.at(-1)) || params.at(-1) == null) {
    hashes.push(params.pop());
    if (params.length === 0) break;
  }
  hashes.reverse();
  let ns = hashes[0] as Record<string, string> | undefined;
  const binds = hashes[1] as Record<string, unknown> | undefined;

  ns ??=
    (this.document as { root?: { namespaces?: Record<string, string> } | null }).root?.namespaces ??
    {};

  return [params as string[], handler, ns, binds];
}

/** @internal */
export function isHash(param: unknown): param is Record<string, unknown> {
  return param != null && Object.getPrototypeOf(param) === Object.prototype;
}

/** @internal */
export function cssInternal(
  this: SearchableHost,
  node: SearchableHost,
  rules: string[],
  handler: unknown,
  ns: Record<string, string>,
): NodeSet {
  return this.xpathInternal(node, this.cssRulesToXpath(rules, ns), handler, ns, null);
}

/** @internal */
export function cssRulesToXpath(
  this: SearchableHost,
  rules: string[],
  ns: Record<string, string>,
): string[] {
  return rules.map((rule) => this.xpathQueryFromCssRule(rule, ns));
}

/** @perf 12x — PERMANENT */
const joinedPaths = new WeakMap<string[], { paths: string[][]; joined: string }>();

/** @internal */
export function xpathQueryFromCssRule(
  this: SearchableHost,
  rule: string,
  ns: Record<string, string>,
) {
  const paths = (
    this.constructor as unknown as { IMPLIED_XPATH_CONTEXTS: readonly string[] }
  ).IMPLIED_XPATH_CONTEXTS.map((impliedXpathContext) => {
    const visitor = new XPathVisitor({
      builtins: BuiltinsConfig.OPTIMAL,
      doctype: (this.document as { xpathDoctype(): XPathVisitor["doctype"] }).xpathDoctype(),
      prefix: impliedXpathContext,
      namespaces: ns,
    });
    return xpathFor(String(rule), { visitor });
  });
  const last = paths.at(-1)!;
  let cached = joinedPaths.get(last);
  if (cached?.paths.length !== paths.length || cached.paths.some((path, i) => path !== paths[i])) {
    joinedPaths.set(last, (cached = { paths, joined: aryJoin(paths, " | ") }));
  }
  return cached.joined;
}

/** @internal */
export function xpathInternal(
  this: SearchableHost,
  node: SearchableHost,
  paths: string[],
  handler: unknown,
  ns: Record<string, string>,
  binds: Record<string, unknown> | null,
): NodeSet {
  const document = node.document;
  if (document == null) return new XML.NodeSet(document);

  if (paths.length === 1) return this.xpathImpl(node, paths[0], handler, ns, binds);

  return new XML.NodeSet(document, [], (combined) => {
    for (const path of paths) {
      this.xpathImpl(node, path, handler, ns, binds).each((set) => combined.push(set));
    }
  });
}

/** @internal */
export function xpathImpl(
  this: SearchableHost,
  node: SearchableHost,
  path: string,
  handler: unknown,
  ns: Record<string, string>,
  binds: Record<string, unknown> | null,
): NodeSet {
  const context = new XML.XPathContext(node);
  context.registerNamespaces(ns);
  context.registerVariables(binds);

  if (!usesLibxml()) path = path.replaceAll("xmlns:", " :");

  return context.evaluate(path, handler) as NodeSet;
}
