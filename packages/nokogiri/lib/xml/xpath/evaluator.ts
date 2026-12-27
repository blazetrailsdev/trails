import { SyntaxError } from "./syntax-error.js";
import { timSort } from "./timsort.js";

const XML_NAMESPACE = "http://www.w3.org/XML/1998/namespace";

export type NodeKind =
  | "root"
  | "fragment"
  | "element"
  | "attribute"
  | "namespace"
  | "text"
  | "comment"
  | "processing-instruction";

/** @noRailsEquivalent PERMANENT */
export interface Tree<N> {
  kind(node: N): NodeKind;
  parent(node: N): N | null;
  contextParent(node: N): N | null;
  root(node: N): N;
  children(node: N): N[] | null;
  attributes(node: N): N[];
  namespaces(node: N): N[];
  localName(node: N): string;
  qualifiedName(node: N): string;
  namespaceUri(node: N): string | null;
  stringValue(node: N): string;
  key(node: N): unknown;
}

export type Value<N> = N[] | string | number | boolean;

/** @noRailsEquivalent PERMANENT */
export interface FunctionContext<N> {
  tree: Tree<N>;
  node: N;
  position: number;
  size: number;
}

/** @noRailsEquivalent PERMANENT */
export type XPathFunction<N> = (context: FunctionContext<N>, args: Value<N>[]) => Value<N> | null;

/** @noRailsEquivalent PERMANENT */
export interface EvaluationContext<N> {
  tree: Tree<N>;
  node: N;
  namespaces: Map<string, string>;
  variables: Map<string, Value<N>>;
  lookupFunction(name: string, namespaceUri: string | null): XPathFunction<N> | undefined;
}

type Token =
  | { type: "op"; value: string }
  | { type: "name"; value: string }
  | { type: "literal"; value: string }
  | { type: "number"; value: number }
  | { type: "var"; value: string };

type Ast =
  | { type: "binary"; op: string; left: Ast; right: Ast }
  | { type: "logical"; op: "and" | "or"; operands: Ast[] }
  | { type: "negate"; operand: Ast }
  | { type: "literal"; value: string }
  | { type: "number"; value: number }
  | { type: "var"; name: string }
  | { type: "call"; name: string; args: Ast[] }
  | { type: "filter"; primary: Ast; predicates: Ast[] }
  | { type: "path"; absolute: boolean; filter: Ast | null; steps: Step[] };

interface Step {
  axis: Axis;
  test:
    | { type: "name"; prefix: string | null; local: string }
    | { type: "node"; kind: string; literal: string | null };
  predicates: Ast[];
  nodeLocal?: true;
}

const NODE_TYPES = ["comment", "text", "processing-instruction", "node"];
const AXES = [
  "ancestor",
  "ancestor-or-self",
  "attribute",
  "child",
  "descendant",
  "descendant-or-self",
  "following",
  "following-sibling",
  "namespace",
  "parent",
  "preceding",
  "preceding-sibling",
  "self",
] as const;

type Axis = (typeof AXES)[number];

function isAxis(name: string): name is Axis {
  return (AXES as readonly string[]).includes(name);
}

function invalid(): never {
  throw Object.assign(new SyntaxError("Invalid expression"), { level: 2 });
}

function tokenize(expression: string): Token[] {
  const tokens: Token[] = [];
  const nameChar = /[\w.\-·À-￿]/u;
  const nameStart = /[A-Za-z_À-￿]/u;
  let i = 0;
  const precedingAllowsOperator = () => {
    const prev = tokens.at(-1);
    if (prev === undefined) return false;
    if (prev.type === "op") return [")", "]", ".", ".."].includes(prev.value);
    return true;
  };
  while (i < expression.length) {
    const c = expression[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    const two = expression.slice(i, i + 2);
    if (["//", "::", "..", "!=", "<=", ">="].includes(two)) {
      tokens.push({ type: "op", value: two });
      i += 2;
      continue;
    }
    if (c === "." && /\d/.test(expression[i + 1] ?? "")) {
      const m = /^\.\d+/.exec(expression.slice(i))!;
      tokens.push({ type: "number", value: Number(m[0]) });
      i += m[0].length;
      continue;
    }
    if ("()[]@,|+=<>/.".includes(c)) {
      tokens.push({ type: "op", value: c });
      i++;
      continue;
    }
    if (c === "-") {
      tokens.push({ type: "op", value: c });
      i++;
      continue;
    }
    if (c === "*") {
      tokens.push(
        precedingAllowsOperator() ? { type: "op", value: "*" } : { type: "name", value: "*" },
      );
      i++;
      continue;
    }
    if (c === '"' || c === "'") {
      const end = expression.indexOf(c, i + 1);
      if (end === -1) invalid();
      tokens.push({ type: "literal", value: expression.slice(i + 1, end) });
      i = end + 1;
      continue;
    }
    if (/\d/.test(c)) {
      const m = /^\d+(\.\d*)?/.exec(expression.slice(i))!;
      tokens.push({ type: "number", value: Number(m[0]) });
      i += m[0].length;
      continue;
    }
    if (c === "$") {
      let j = i + 1;
      while (j < expression.length && (nameChar.test(expression[j]) || expression[j] === ":")) j++;
      tokens.push({ type: "var", value: expression.slice(i + 1, j) });
      i = j;
      continue;
    }
    if (nameStart.test(c)) {
      let j = i;
      while (j < expression.length && nameChar.test(expression[j])) j++;
      if (expression[j] === ":" && expression[j + 1] !== ":") {
        if (expression[j + 1] === "*") {
          j += 2;
        } else if (nameStart.test(expression[j + 1] ?? "")) {
          j++;
          while (j < expression.length && nameChar.test(expression[j])) j++;
        }
      }
      const name = expression.slice(i, j);
      if (precedingAllowsOperator() && ["and", "or", "mod", "div"].includes(name)) {
        tokens.push({ type: "op", value: name });
      } else {
        tokens.push({ type: "name", value: name });
      }
      i = j;
      continue;
    }
    invalid();
  }
  return tokens;
}

class Parser {
  private pos = 0;

  constructor(private readonly tokens: Token[]) {}

  parse(): Ast {
    const ast = this.orExpr();
    if (this.pos < this.tokens.length) invalid();
    return ast;
  }

  private peek(offset = 0): Token | undefined {
    return this.tokens[this.pos + offset];
  }

  private isOp(value: string, offset = 0): boolean {
    const t = this.peek(offset);
    return t !== undefined && t.type === "op" && t.value === value;
  }

  private expectOp(value: string): void {
    if (!this.isOp(value)) invalid();
    this.pos++;
  }

  private binary(next: () => Ast, ops: string[]): Ast {
    let left = next();
    for (;;) {
      const t = this.peek();
      if (t?.type !== "op" || !ops.includes(t.value)) return left;
      this.pos++;
      left = { type: "binary", op: t.value, left, right: next() };
    }
  }

  /** @perf 1.1x — PERMANENT */
  private logical(next: () => Ast, op: "and" | "or"): Ast {
    const operands = [next()];
    while (this.isOp(op)) {
      this.pos++;
      operands.push(next());
    }
    return operands.length === 1 ? operands[0] : { type: "logical", op, operands };
  }

  private orExpr(): Ast {
    return this.logical(() => this.andExpr(), "or");
  }

  private andExpr(): Ast {
    return this.logical(() => this.equalityExpr(), "and");
  }

  private equalityExpr(): Ast {
    return this.binary(() => this.relationalExpr(), ["=", "!="]);
  }

  private relationalExpr(): Ast {
    return this.binary(() => this.additiveExpr(), ["<", ">", "<=", ">="]);
  }

  private additiveExpr(): Ast {
    return this.binary(() => this.multiplicativeExpr(), ["+", "-"]);
  }

  private multiplicativeExpr(): Ast {
    return this.binary(() => this.unaryExpr(), ["*", "div", "mod"]);
  }

  private unaryExpr(): Ast {
    if (this.isOp("-")) {
      this.pos++;
      return { type: "negate", operand: this.unaryExpr() };
    }
    return this.binary(() => this.pathExpr(), ["|"]);
  }

  private startsFilter(): boolean {
    const t = this.peek();
    if (t === undefined) return false;
    if (t.type === "literal" || t.type === "number" || t.type === "var") return true;
    if (t.type === "op") return t.value === "(";
    return (
      this.isOp("(", 1) && !NODE_TYPES.includes(t.value) && !(this.isOp("::", 1) && isAxis(t.value))
    );
  }

  private pathExpr(): Ast {
    if (this.startsFilter()) {
      const primary = this.primaryExpr();
      const predicates = this.predicates();
      const filter: Ast = predicates.length ? { type: "filter", primary, predicates } : primary;
      if (this.isOp("/") || this.isOp("//")) {
        const steps: Step[] = [];
        this.continuePath(steps);
        return {
          type: "path",
          absolute: false,
          filter,
          steps: collapseDescendantSteps(steps),
        };
      }
      return filter;
    }
    const steps: Step[] = [];
    let absolute = false;
    if (this.isOp("/")) {
      this.pos++;
      absolute = true;
      if (!this.startsStep()) return { type: "path", absolute, filter: null, steps };
    } else if (this.isOp("//")) {
      this.pos++;
      absolute = true;
      steps.push(descendantOrSelfStep());
    }
    steps.push(this.step());
    this.continuePath(steps);
    return { type: "path", absolute, filter: null, steps: collapseDescendantSteps(steps) };
  }

  private continuePath(steps: Step[]): void {
    for (;;) {
      if (this.isOp("/")) {
        this.pos++;
      } else if (this.isOp("//")) {
        this.pos++;
        steps.push(descendantOrSelfStep());
      } else {
        return;
      }
      steps.push(this.step());
    }
  }

  private startsStep(): boolean {
    const t = this.peek();
    if (t === undefined) return false;
    if (t.type === "name") return true;
    return t.type === "op" && [".", "..", "@"].includes(t.value);
  }

  private step(): Step {
    if (this.isOp(".")) {
      this.pos++;
      return { axis: "self", test: { type: "node", kind: "any", literal: null }, predicates: [] };
    }
    if (this.isOp("..")) {
      this.pos++;
      return {
        axis: "parent",
        test: { type: "node", kind: "node", literal: null },
        predicates: [],
      };
    }
    let axis: Axis = "child";
    if (this.isOp("@")) {
      this.pos++;
      axis = "attribute";
    } else {
      const t = this.peek();
      if (t?.type === "name" && this.isOp("::", 1)) {
        if (!isAxis(t.value)) invalid();
        axis = t.value;
        this.pos += 2;
      }
    }
    const t = this.peek();
    if (t?.type !== "name") invalid();
    this.pos++;
    let test: Step["test"];
    if (NODE_TYPES.includes(t.value) && this.isOp("(")) {
      this.pos++;
      let literal: string | null = null;
      const lit = this.peek();
      if (t.value === "processing-instruction" && lit?.type === "literal") {
        literal = lit.value;
        this.pos++;
      }
      this.expectOp(")");
      test = { type: "node", kind: t.value, literal };
    } else {
      const colon = t.value.indexOf(":");
      test =
        colon === -1
          ? { type: "name", prefix: null, local: t.value }
          : { type: "name", prefix: t.value.slice(0, colon), local: t.value.slice(colon + 1) };
    }
    return { axis, test, predicates: this.predicates() };
  }

  private predicates(): Ast[] {
    const predicates: Ast[] = [];
    while (this.isOp("[")) {
      this.pos++;
      predicates.push(this.orExpr());
      this.expectOp("]");
    }
    return predicates;
  }

  private primaryExpr(): Ast {
    const t = this.peek()!;
    this.pos++;
    if (t.type === "literal") return { type: "literal", value: t.value };
    if (t.type === "number") return { type: "number", value: t.value };
    if (t.type === "var") return { type: "var", name: t.value };
    if (t.type === "op") {
      const expr = this.orExpr();
      this.expectOp(")");
      return expr;
    }
    this.expectOp("(");
    const args: Ast[] = [];
    if (!this.isOp(")")) {
      args.push(this.orExpr());
      while (this.isOp(",")) {
        this.pos++;
        args.push(this.orExpr());
      }
    }
    this.expectOp(")");
    return { type: "call", name: t.value, args };
  }
}

function descendantOrSelfStep(): Step {
  return {
    axis: "descendant-or-self",
    test: { type: "node", kind: "node", literal: null },
    predicates: [],
  };
}

const BOOLEAN_FUNCTIONS = new Set([
  "not",
  "true",
  "false",
  "boolean",
  "contains",
  "starts-with",
  "lang",
]);
const COMPARISON_OPS = new Set(["=", "!=", "<", ">", "<=", ">="]);

function usesContextPosition(ast: Ast): boolean {
  switch (ast.type) {
    case "call":
      return ast.name === "position" || ast.name === "last" || ast.args.some(usesContextPosition);
    case "binary":
      return usesContextPosition(ast.left) || usesContextPosition(ast.right);
    case "logical":
      return ast.operands.some(usesContextPosition);
    case "negate":
      return usesContextPosition(ast.operand);
    case "filter":
      return usesContextPosition(ast.primary);
    case "path":
      return ast.filter !== null && usesContextPosition(ast.filter);
    default:
      return false;
  }
}

function isPositionIndependent(predicate: Ast): boolean {
  if (usesContextPosition(predicate)) return false;
  switch (predicate.type) {
    case "path":
    case "logical":
      return true;
    case "binary":
      return COMPARISON_OPS.has(predicate.op);
    case "call":
      return (
        predicate.name.startsWith("nokogiri-builtin:") || BOOLEAN_FUNCTIONS.has(predicate.name)
      );
    default:
      return false;
  }
}

/** @perf 10x — PERMANENT */
function collapseDescendantSteps(steps: Step[]): Step[] {
  const collapsed: Step[] = [];
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    const next = steps[i + 1];
    if (
      step.axis === "descendant-or-self" &&
      step.test.type === "node" &&
      step.test.kind === "node" &&
      step.predicates.length === 0 &&
      next !== undefined &&
      next.axis === "child" &&
      next.predicates.every(isPositionIndependent)
    ) {
      collapsed.push({ ...next, axis: "descendant", nodeLocal: true });
      i++;
    } else {
      collapsed.push(step);
    }
  }
  return collapsed;
}

function stringToNumber(s: string): number {
  return /^\s*-?(\d+(\.\d*)?|\.\d+)\s*$/.test(s) ? Number(s) : NaN;
}

function numberToString(n: number): string {
  if (Number.isNaN(n)) return "NaN";
  if (n === Infinity) return "Infinity";
  if (n === -Infinity) return "-Infinity";
  if (Object.is(n, -0)) return "0";
  if (Number.isInteger(n)) return n.toFixed(0);
  return String(n);
}

/** @perf 20x — PERMANENT */
const DOCUMENT_ORDER_AXES: ReadonlySet<Axis> = new Set<Axis>([
  "child",
  "descendant",
  "descendant-or-self",
  "self",
  "attribute",
  "following-sibling",
]);

interface SubtreeIndex<N> {
  order: Map<unknown, number>;
  end: Map<unknown, number>;
  matches: N[];
}

class Evaluator<N> {
  private orderIndex: Map<unknown, number> | null = null;
  private readonly treeStarts: number[] = [];
  private detached: boolean | null = null;
  /** @perf 10x — PERMANENT */
  private readonly stepIndexes = new Map<Step, Map<unknown, SubtreeIndex<N>>>();
  /** @perf 3x — PERMANENT */
  private readonly childrenCache = new Map<unknown, N[]>();
  /** @perf 3x — PERMANENT */
  private readonly functionCache = new Map<
    Ast | string,
    { core: CoreFunction<N> | undefined; fn: XPathFunction<N> | undefined }
  >();

  constructor(private readonly ctx: EvaluationContext<N>) {}

  /** @perf 3x — PERMANENT */
  private childrenOf(node: N): N[] {
    const key = this.tree.key(node);
    const cached = this.childrenCache.get(key);
    if (cached !== undefined) return cached;
    const children = this.tree.children(node);
    if (children === null) return [];
    this.childrenCache.set(key, children);
    return children;
  }

  get tree(): Tree<N> {
    return this.ctx.tree;
  }

  toStr(value: Value<N>): string {
    if (Array.isArray(value)) {
      return value.length === 0 ? "" : this.tree.stringValue(this.sorted(value)[0]);
    }
    if (typeof value === "number") return numberToString(value);
    if (typeof value === "boolean") return value ? "true" : "false";
    return value;
  }

  toNum(value: Value<N>): number {
    if (typeof value === "number") return value;
    if (typeof value === "boolean") return value ? 1 : 0;
    return stringToNumber(this.toStr(value));
  }

  toBool(value: Value<N>): boolean {
    if (Array.isArray(value)) return value.length > 0;
    if (typeof value === "number") return value !== 0 && !Number.isNaN(value);
    if (typeof value === "string") return value.length > 0;
    return value;
  }

  /** @perf 20x — PERMANENT */
  private order(node: N): number {
    if (this.orderIndex === null) {
      this.orderIndex = new Map();
      this.indexOrder(this.tree.root(this.ctx.node));
    }
    const index = this.orderIndex.get(this.tree.key(node));
    if (index !== undefined) return index;
    if (this.tree.kind(node) === "namespace") {
      const owner = this.tree.parent(node)!;
      const ownerOrder = this.order(owner);
      this.tree.namespaces(owner).forEach((ns, j) => {
        this.orderIndex!.set(this.tree.key(ns), ownerOrder + (j + 1) * 1e-7);
      });
      return this.orderIndex.get(this.tree.key(node)) ?? Number.MAX_SAFE_INTEGER;
    }
    let top = node;
    for (
      let p = this.tree.parent(top);
      p !== null && !this.orderIndex.has(this.tree.key(p));
      p = this.tree.parent(top)
    ) {
      top = p;
    }
    this.indexOrder(top);
    return this.orderIndex.get(this.tree.key(node)) ?? Number.MAX_SAFE_INTEGER;
  }

  private indexOrder(top: N): void {
    let i = this.orderIndex!.size;
    this.treeStarts.push(i);
    const stack: N[] = [top];
    while (stack.length > 0) {
      const n = stack.pop()!;
      const order = i++;
      this.orderIndex!.set(this.tree.key(n), order);
      this.tree.attributes(n).forEach((a, j) => {
        this.orderIndex!.set(this.tree.key(a), order + 0.5 + j * 1e-6);
      });
      const children = this.childrenOf(n);
      for (let j = children.length - 1; j >= 0; j--) stack.push(children[j]);
    }
  }

  /** @perf 10x — PERMANENT */
  private subtreeIndex(step: Step, node: N): SubtreeIndex<N> | null {
    const byNode = this.stepIndexes.get(step);
    if (byNode === undefined) {
      this.stepIndexes.set(step, new Map());
      return null;
    }
    const cached = byNode.get(this.tree.key(node));
    if (cached !== undefined) return cached;
    const index: SubtreeIndex<N> = { order: new Map(), end: new Map(), matches: [] };
    const preorder: N[] = [];
    const stack: N[] = [node];
    while (stack.length > 0) {
      const n = stack.pop()!;
      index.order.set(this.tree.key(n), preorder.length);
      preorder.push(n);
      const children = this.childrenOf(n);
      for (let j = children.length - 1; j >= 0; j--) stack.push(children[j]);
    }
    for (let k = preorder.length - 1; k >= 0; k--) {
      const key = this.tree.key(preorder[k]);
      const last = this.childrenOf(preorder[k]).at(-1);
      index.end.set(key, last === undefined ? k : index.end.get(this.tree.key(last))!);
      byNode.set(key, index);
    }
    for (let k = 1; k < preorder.length; k++) {
      const n = preorder[k];
      if (this.matches(step, n) && step.predicates.every((p) => this.test(p, n, 1, 1))) {
        index.matches.push(n);
      }
    }
    return index;
  }

  /** @perf 10x — PERMANENT */
  private nodeLocalDescendants(step: Step, node: N): N[] {
    const index = this.subtreeIndex(step, node);
    if (index === null) {
      return this.descendants(node).filter(
        (n) => this.matches(step, n) && step.predicates.every((p) => this.test(p, n, 1, 1)),
      );
    }
    const key = this.tree.key(node);
    const start = index.order.get(key)!;
    const end = index.end.get(key)!;
    const matches = index.matches;
    let lo = 0;
    let hi = matches.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (index.order.get(this.tree.key(matches[mid]))! <= start) lo = mid + 1;
      else hi = mid;
    }
    const result: N[] = [];
    for (
      let k = lo;
      k < matches.length && index.order.get(this.tree.key(matches[k]))! <= end;
      k++
    ) {
      result.push(matches[k]);
    }
    return result;
  }

  /** @perf 1.1x — PERMANENT */
  private unique(nodes: N[]): N[] {
    if (nodes.length < 2) return nodes;
    const seen = new Set<unknown>();
    return nodes.filter((n) => {
      const key = this.tree.key(n);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  sorted(nodes: N[]): N[] {
    if (nodes.length < 2) return nodes;
    const unique = this.unique(nodes);
    const orders = unique.map((node) => this.order(node));
    if (
      this.treeStarts.some(
        (start) => orders.some((o) => o < start) && orders.some((o) => o >= start),
      )
    ) {
      return timSort(unique, (a, b) => this.cmpNodes(this.order(a), this.order(b)));
    }
    return unique.sort((a, b) => this.order(a) - this.order(b));
  }

  private cmpNodes(order1: number, order2: number): number {
    if (this.treeStarts.some((start) => order1 < start !== order2 < start)) return -2;
    return order1 - order2;
  }

  evaluate(ast: Ast, node: N, position: number, size: number): Value<N> {
    switch (ast.type) {
      case "literal":
        return ast.value;
      case "number":
        return ast.value;
      case "var": {
        const value = this.ctx.variables.get(ast.name);
        if (value === undefined)
          throw Object.assign(new SyntaxError("Undefined variable"), { level: 2 });
        return value;
      }
      case "negate":
        return -this.toNum(this.evaluate(ast.operand, node, position, size));
      case "binary":
        return this.binary(ast, node, position, size);
      case "logical":
        return this.logical(ast, node, position, size);
      case "call":
        return this.call(ast, node, position, size);
      case "filter": {
        const value = this.evaluate(ast.primary, node, position, size);
        if (!Array.isArray(value)) invalid();
        return ast.predicates.reduce((set, p) => this.filter(set, p), this.sorted(value));
      }
      case "path":
        return this.path(ast, node, position, size);
    }
  }

  /** @perf 1.5x — PERMANENT */
  private test(ast: Ast, node: N, position: number, size: number): boolean {
    if (ast.type === "logical") return this.logical(ast, node, position, size);
    if (ast.type === "call" && ast.name === "not" && ast.args.length === 1) {
      return !this.test(ast.args[0], node, position, size);
    }
    if (ast.type === "path" && !ast.absolute && ast.filter === null && ast.steps.length === 1) {
      const step = ast.steps[0];
      if (step.axis === "self") {
        return (
          this.matches(step, node) &&
          step.predicates.every((p) => {
            const value = this.evaluate(p, node, 1, 1);
            return typeof value === "number" ? value === 1 : this.toBool(value);
          })
        );
      }
    }
    return this.toBool(this.evaluate(ast, node, position, size));
  }

  private logical(
    ast: Extract<Ast, { type: "logical" }>,
    node: N,
    position: number,
    size: number,
  ): boolean {
    const isOr = ast.op === "or";
    for (const operand of ast.operands) {
      if (this.test(operand, node, position, size) === isOr) return isOr;
    }
    return !isOr;
  }

  private binary(
    ast: Extract<Ast, { type: "binary" }>,
    node: N,
    position: number,
    size: number,
  ): Value<N> {
    if (ast.op === "|" && this.isDetached()) {
      return this.sorted(this.union(ast, node, position, size));
    }
    const left = this.evaluate(ast.left, node, position, size);
    const right = this.evaluate(ast.right, node, position, size);
    switch (ast.op) {
      case "|":
        if (!Array.isArray(left) || !Array.isArray(right)) invalid();
        return this.sorted([...left, ...right]);
      case "+":
        return this.toNum(left) + this.toNum(right);
      case "-":
        return this.toNum(left) - this.toNum(right);
      case "*":
        return this.toNum(left) * this.toNum(right);
      case "div":
        return this.toNum(left) / this.toNum(right);
      case "mod":
        return this.toNum(left) % this.toNum(right);
      default:
        return this.compare(ast.op, left, right);
    }
  }

  /** @perf 1.5x — PERMANENT */
  private isDetached(): boolean {
    if (this.detached === null) {
      let top = this.ctx.node;
      for (let p = this.tree.parent(top); p !== null; p = this.tree.parent(top)) top = p;
      this.detached = this.tree.kind(top) !== "root";
    }
    return this.detached;
  }

  private union(ast: Ast, node: N, position: number, size: number): N[] {
    if (ast.type === "binary" && ast.op === "|") {
      const left = this.union(ast.left, node, position, size);
      return this.unique([...left, ...this.union(ast.right, node, position, size)]);
    }
    const value =
      ast.type === "path"
        ? this.path(ast, node, position, size, false)
        : this.evaluate(ast, node, position, size);
    if (!Array.isArray(value)) invalid();
    return value;
  }

  private compare(op: string, left: Value<N>, right: Value<N>): boolean {
    if (typeof left === "boolean" || typeof right === "boolean") {
      return this.compareAtoms(op, this.toBool(left), this.toBool(right));
    }
    if (Array.isArray(left) || Array.isArray(right)) {
      if (Array.isArray(left) && Array.isArray(right)) {
        const rights = right.map((n) => this.tree.stringValue(n));
        return left.some((l) =>
          rights.some((r) => this.compareAtoms(op, this.tree.stringValue(l), r)),
        );
      }
      if (Array.isArray(left)) {
        return left.some((l) => this.compareAtoms(op, this.atomFor(l, right), right));
      }
      return (right as N[]).some((r) => this.compareAtoms(op, left, this.atomFor(r, left)));
    }
    return this.compareAtoms(op, left, right);
  }

  private atomFor(node: N, other: Value<N>): string | number | boolean {
    const s = this.tree.stringValue(node);
    return typeof other === "number" ? stringToNumber(s) : s;
  }

  private compareAtoms(op: string, a: Value<N>, b: Value<N>): boolean {
    if (op === "=" || op === "!=") {
      let eq: boolean;
      if (typeof a === "boolean" || typeof b === "boolean") eq = this.toBool(a) === this.toBool(b);
      else if (typeof a === "number" || typeof b === "number") eq = this.toNum(a) === this.toNum(b);
      else eq = this.toStr(a) === this.toStr(b);
      return op === "=" ? eq : !eq;
    }
    const x = this.toNum(a);
    const y = this.toNum(b);
    if (op === "<") return x < y;
    if (op === ">") return x > y;
    if (op === "<=") return x <= y;
    return x >= y;
  }

  private path(
    ast: Extract<Ast, { type: "path" }>,
    node: N,
    position: number,
    size: number,
    sort = true,
  ): Value<N> {
    let set: N[];
    if (ast.filter !== null) {
      const value = this.evaluate(ast.filter, node, position, size);
      if (!Array.isArray(value)) invalid();
      set = value;
    } else {
      set = [ast.absolute ? this.tree.root(node) : node];
    }
    for (const step of ast.steps) {
      const next: N[] = [];
      for (const n of set) {
        if (!sort && step.nodeLocal === true && step.predicates.length > 0) {
          for (const parent of [n, ...this.descendants(n)]) {
            for (const c of this.childrenOf(parent)) {
              if (this.matches(step, c) && step.predicates.every((p) => this.test(p, c, 1, 1))) {
                next.push(c);
              }
            }
          }
          continue;
        }
        const indexed = step.nodeLocal === true ? this.nodeLocalDescendants(step, n) : null;
        let selected = indexed ?? this.axis(step.axis, n).filter((c) => this.matches(step, c));
        if (indexed === null) for (const p of step.predicates) selected = this.filter(selected, p);
        for (const c of selected) next.push(c);
      }
      if (!sort) set = this.unique(next);
      else set = set.length === 1 && DOCUMENT_ORDER_AXES.has(step.axis) ? next : this.sorted(next);
    }
    return set;
  }

  private filter(nodes: N[], predicate: Ast): N[] {
    return nodes.filter((n, i) => {
      const value = this.evaluate(predicate, n, i + 1, nodes.length);
      return typeof value === "number" ? value === i + 1 : this.toBool(value);
    });
  }

  private axis(axis: Axis, node: N): N[] {
    const t = this.tree;
    const descendants = (n: N): N[] => this.descendants(n);
    const ancestors = (first: N | null): N[] => {
      const result: N[] = [];
      for (let p = first; p !== null; p = t.parent(p)) result.push(p);
      return result;
    };
    const siblings = (n: N): [N[], N[]] => {
      const parent = t.parent(n);
      if (parent === null || t.kind(n) === "attribute" || t.kind(n) === "namespace") {
        return [[], []];
      }
      const all = this.childrenOf(parent);
      const key = t.key(n);
      const i = all.findIndex((c) => t.key(c) === key);
      return [all.slice(0, i), all.slice(i + 1)];
    };
    switch (axis) {
      case "child":
        return this.childrenOf(node);
      case "descendant":
        return descendants(node);
      case "descendant-or-self":
        return [node, ...descendants(node)];
      case "self":
        return [node];
      case "parent": {
        const p = t.contextParent(node);
        return p === null ? [] : [p];
      }
      case "ancestor":
        return ancestors(t.contextParent(node));
      case "ancestor-or-self":
        return [node, ...ancestors(t.parent(node))];
      case "attribute":
        return t.attributes(node);
      case "namespace":
        return t.namespaces(node);
      case "following-sibling":
        return siblings(node)[1];
      case "preceding-sibling":
        return siblings(node)[0].reverse();
      case "following": {
        const result: N[] = [];
        for (let n: N | null = node; n !== null; n = t.parent(n)) {
          for (const s of siblings(n)[1]) result.push(s, ...descendants(s));
        }
        return this.sorted(result);
      }
      case "preceding": {
        const result: N[] = [];
        for (let n: N | null = node; n !== null; n = t.parent(n)) {
          for (const s of siblings(n)[0]) result.push(s, ...descendants(s));
        }
        return this.sorted(result).reverse();
      }
    }
  }

  descendants(node: N): N[] {
    const result: N[] = [];
    const stack = [...this.childrenOf(node)].reverse();
    while (stack.length > 0) {
      const n = stack.pop()!;
      result.push(n);
      const children = this.childrenOf(n);
      for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]);
    }
    return result;
  }

  rootOf(node: N): N {
    return this.tree.root(node);
  }

  private matches(step: Step, node: N): boolean {
    const t = this.tree;
    const kind = t.kind(node);
    const test = step.test;
    if (test.type === "node") {
      if (test.kind === "any") return true;
      if (test.kind === "node") return kind !== "fragment";
      if (test.kind === "text") return kind === "text";
      if (test.kind === "comment") return kind === "comment";
      return (
        kind === "processing-instruction" &&
        (test.literal === null || t.localName(node) === test.literal)
      );
    }
    const principal =
      step.axis === "attribute" ? "attribute" : step.axis === "namespace" ? "namespace" : "element";
    if (kind !== principal) return false;
    let uri: string | null = null;
    if (test.prefix !== null) {
      const resolved = this.ctx.namespaces.get(test.prefix);
      if (resolved === undefined)
        throw Object.assign(new SyntaxError("Undefined namespace prefix"), { level: 2 });
      uri = resolved;
    }
    if (test.local === "*") return test.prefix === null || t.namespaceUri(node) === uri;
    return t.localName(node) === test.local && t.namespaceUri(node) === uri;
  }

  private call(
    ast: Extract<Ast, { type: "call" }>,
    node: N,
    position: number,
    size: number,
  ): Value<N> {
    if (ast.name === "not" && ast.args.length === 1) {
      return !this.test(ast.args[0], node, position, size);
    }
    const colon = ast.name.indexOf(":");
    /** @perf 1.6x — PERMANENT */
    const cacheKey = colon === -1 ? ast : ast.name;
    let resolved = this.functionCache.get(cacheKey);
    if (resolved === undefined) {
      let uri: string | null = null;
      let local = ast.name;
      if (colon !== -1) {
        const prefix = ast.name.slice(0, colon);
        local = ast.name.slice(colon + 1);
        const namespace = this.ctx.namespaces.get(prefix);
        if (namespace === undefined)
          throw Object.assign(new SyntaxError("Undefined namespace prefix"), { level: 2 });
        uri = namespace;
      }
      const core = uri === null ? CORE_FUNCTIONS[local] : undefined;
      resolved =
        core !== undefined
          ? { core: core as unknown as CoreFunction<N>, fn: undefined }
          : { core: undefined, fn: this.ctx.lookupFunction(local, uri) };
      this.functionCache.set(cacheKey, resolved);
    }
    const args = ast.args.map((a) => this.evaluate(a, node, position, size));
    if (resolved.core !== undefined) {
      return resolved.core.call(this, { node, position, size }, args);
    }
    const fn = resolved.fn;
    if (fn === undefined)
      throw Object.assign(new SyntaxError(`Unregistered function: ${ast.name}`), { level: 2 });
    const result = fn({ tree: this.tree, node, position, size }, args);
    if (result === null) throw Object.assign(new SyntaxError("Stack usage error"), { level: 2 });
    return result;
  }

  localName(nodes: Value<N>, context: N): string {
    const list = this.contextList(nodes, context);
    if (list.length === 0) return "";
    const n = list[0];
    const kind = this.tree.kind(n);
    return kind === "element" ||
      kind === "attribute" ||
      kind === "namespace" ||
      kind === "processing-instruction"
      ? this.tree.localName(n)
      : "";
  }

  contextList(nodes: Value<N> | undefined, context: N): N[] {
    if (nodes === undefined) return [context];
    if (!Array.isArray(nodes)) throw Object.assign(new SyntaxError("Invalid type"), { level: 2 });
    return this.sorted(nodes);
  }
}

type CoreFunction<N = never> = (
  this: Evaluator<N>,
  context: { node: N; position: number; size: number },
  args: Value<N>[],
) => Value<N>;

const CORE_FUNCTIONS: Record<string, CoreFunction<unknown>> = {
  last(context) {
    return context.size;
  },
  position(context) {
    return context.position;
  },
  count(_context, [nodes]) {
    if (!Array.isArray(nodes)) throw Object.assign(new SyntaxError("Invalid type"), { level: 2 });
    return nodes.length;
  },
  "local-name"(context, [nodes]) {
    return this.localName(nodes, context.node);
  },
  name(context, [nodes]) {
    const list = this.contextList(nodes, context.node);
    if (list.length === 0) return "";
    const kind = this.tree.kind(list[0]);
    return kind === "element" ||
      kind === "attribute" ||
      kind === "namespace" ||
      kind === "processing-instruction"
      ? this.tree.qualifiedName(list[0])
      : "";
  },
  "namespace-uri"(context, [nodes]) {
    const list = this.contextList(nodes, context.node);
    return list.length === 0 ? "" : (this.tree.namespaceUri(list[0]) ?? "");
  },
  string(context, [value]) {
    return this.toStr(value ?? [context.node]);
  },
  concat(_context, args) {
    if (args.length < 2)
      throw Object.assign(new SyntaxError("Invalid number of arguments"), { level: 2 });
    return args.map((a) => this.toStr(a)).join("");
  },
  "starts-with"(_context, [a, b]) {
    return this.toStr(a).startsWith(this.toStr(b));
  },
  contains(_context, [a, b]) {
    return this.toStr(a).includes(this.toStr(b));
  },
  "substring-before"(_context, [a, b]) {
    const s = this.toStr(a);
    const i = s.indexOf(this.toStr(b));
    return i === -1 ? "" : s.slice(0, i);
  },
  "substring-after"(_context, [a, b]) {
    const s = this.toStr(a);
    const needle = this.toStr(b);
    const i = s.indexOf(needle);
    return i === -1 ? "" : s.slice(i + needle.length);
  },
  substring(_context, [a, b, c]) {
    const chars = [...this.toStr(a)];
    const start = Math.round(this.toNum(b));
    const end = c === undefined ? Infinity : start + Math.round(this.toNum(c));
    return chars.filter((_, i) => i + 1 >= start && i + 1 < end).join("");
  },
  "string-length"(context, [a]) {
    return [...this.toStr(a ?? [context.node])].length;
  },
  "normalize-space"(context, [a]) {
    return this.toStr(a ?? [context.node])
      .replace(/[ \t\r\n]+/g, " ")
      .replace(/^ | $/g, "");
  },
  translate(_context, [a, b, c]) {
    const from = [...this.toStr(b)];
    const to = [...this.toStr(c)];
    return [...this.toStr(a)]
      .map((ch) => {
        const i = from.indexOf(ch);
        return i === -1 ? ch : (to[i] ?? "");
      })
      .join("");
  },
  boolean(_context, [a]) {
    return this.toBool(a);
  },
  not(_context, [a]) {
    return !this.toBool(a);
  },
  true() {
    return true;
  },
  false() {
    return false;
  },
  number(context, [a]) {
    return this.toNum(a ?? [context.node]);
  },
  sum(_context, [nodes]) {
    if (!Array.isArray(nodes)) throw Object.assign(new SyntaxError("Invalid type"), { level: 2 });
    return nodes.reduce<number>((total, n) => total + stringToNumber(this.tree.stringValue(n)), 0);
  },
  floor(_context, [a]) {
    return Math.floor(this.toNum(a));
  },
  ceiling(_context, [a]) {
    return Math.ceil(this.toNum(a));
  },
  id(context, [a]) {
    const tokens = (
      Array.isArray(a) ? a.map((n) => this.tree.stringValue(n)).join(" ") : this.toStr(a)
    )
      .split(/[ \t\r\n]+/)
      .filter((token) => token.length > 0);
    return this.descendants(this.rootOf(context.node)).filter(
      (n) =>
        this.tree.kind(n) === "element" &&
        this.tree
          .attributes(n)
          .some(
            (attr) =>
              this.tree.localName(attr) === "id" &&
              [null, XML_NAMESPACE].includes(this.tree.namespaceUri(attr)) &&
              tokens.includes(this.tree.stringValue(attr)),
          ),
    );
  },
  lang(context, [a]) {
    const lang = this.toStr(a).toLowerCase();
    for (let n: unknown = context.node; n !== null; n = this.tree.parent(n)) {
      const attr = this.tree
        .attributes(n)
        .find(
          (x) => this.tree.localName(x) === "lang" && this.tree.namespaceUri(x) === XML_NAMESPACE,
        );
      if (attr !== undefined) {
        const value = this.tree.stringValue(attr).toLowerCase();
        return value === lang || value.startsWith(`${lang}-`);
      }
    }
    return false;
  },
  round(_context, [a]) {
    const n = this.toNum(a);
    return Number.isFinite(n) ? Math.floor(n + 0.5) : n;
  },
};

/** @perf 2% — PERMANENT */
const compiled = new Map<string, Ast>();

/** @perf 2% — PERMANENT */
function compile(expression: string): Ast {
  let ast = compiled.get(expression);
  if (ast === undefined) {
    ast = new Parser(tokenize(expression)).parse();
    if (compiled.size >= 1024) compiled.clear();
    compiled.set(expression, ast);
  }
  return ast;
}

/** @noRailsEquivalent PERMANENT */
export function evaluate<N>(expression: string, context: EvaluationContext<N>): Value<N> {
  try {
    const ast = compile(expression);
    const evaluator = new Evaluator(context);
    const value = evaluator.evaluate(ast, context.node, 1, 1);
    if (!Array.isArray(value) || (ast.type === "path" && ast.steps.length > 0)) return value;
    return evaluator.sorted(value);
  } catch (e) {
    if (e instanceof SyntaxError && e.str1 == null) Object.assign(e, { str1: expression });
    throw e;
  }
}

/** @noRailsEquivalent PERMANENT */
export function toXPathString<N>(tree: Tree<N>, value: Value<N>): string {
  if (Array.isArray(value)) return value.length === 0 ? "" : tree.stringValue(value[0]);
  if (typeof value === "number") return numberToString(value);
  if (typeof value === "boolean") return value ? "true" : "false";
  return value;
}
