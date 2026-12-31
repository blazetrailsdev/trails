import { assert, assertEqual, assertOperator } from "@blazetrails/activesupport/testing/assertions";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { aryJoin } from "@blazetrails/ruby-compat/array";
import { block as rbBlock, type Block, rbBlockGivenP } from "@blazetrails/ruby-compat/hash";
import type { Range } from "@blazetrails/ruby-compat/range";
import { LocalJumpError } from "@blazetrails/ruby-compat/local-jump-error";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { rbInspect, TopLevel } from "@blazetrails/ruby-compat/object";
import {
  HTML5,
  XML,
  type Html5DocumentFragment,
  type Html5Node,
  type NodeSet,
} from "@blazetrails/nokogiri";
import { Testing } from "../testing.js";
import { HTMLSelector, type EqualityTests } from "./selector-assertions/html-selector.js";

export interface SelectorAssertionsHost {
  selected?: NodeSet | Html5DocumentFragment | null;
  documentRootElement(): unknown;
}

type AssertDomArgument =
  | string
  | number
  | boolean
  | RegExp
  | null
  | undefined
  | Html5Node
  | NodeSet
  | Html5DocumentFragment
  | Record<string, unknown>
  | Range<number>
  | unknown[];

type AssertDomBlock = { call(selected: NodeSet): unknown }["call"] & Omit<Block<unknown>, never>;

export function cssSelect(this: SelectorAssertionsHost, ...args: unknown[]): NodeSet {
  if (args.length === 0) throw new ArgumentError("you at least need a selector argument");

  const root = args.length === 1 ? this.documentRootElement() : args.shift();

  return nodeset(root).css(args[0]);
}

export function assertDom(
  this: SelectorAssertionsHost,
  ...args: AssertDomArgument[] | [...AssertDomArgument[], AssertDomBlock]
): NodeSet | undefined {
  const block = rbBlockGivenP(args.at(-1)) ? (args.pop() as AssertDomBlock) : null;
  this.selected ??= null;

  const selector = new HTMLSelector(args, this.selected, () => nodeset(this.documentRootElement()));
  return domAssertions.call(this, selector, block);
}

export const assertSelect = assertDom;

export function assertNotDom(
  this: SelectorAssertionsHost,
  ...args: AssertDomArgument[] | [...AssertDomArgument[], AssertDomBlock]
): NodeSet | undefined {
  const block = rbBlockGivenP(args.at(-1)) ? (args.pop() as AssertDomBlock) : null;
  this.selected ??= null;

  const selector = new HTMLSelector(args, this.selected, { refute: true }, () =>
    nodeset(this.documentRootElement()),
  );
  return domAssertions.call(this, selector, block);
}

export const refuteDom = assertNotDom;
export const assertNotSelect = assertNotDom;
export const refuteSelect = assertNotDom;

/** @internal */
function domAssertions(
  this: SelectorAssertionsHost,
  selector: HTMLSelector,
  block: AssertDomBlock | null,
): NodeSet | undefined {
  if (selector.isSelectingNoBody()) {
    assert(true);
    return;
  }

  const { count, maximum: max } = selector.tests;

  const matches = selector.select();
  assertSizeMatchBang(matches.size, selector.tests, selector.cssSelector, selector.message);

  if (block) {
    if (count === 0 || max === 0) {
      throw new ArgumentError(
        "Cannot be called with a block when asserting that a selector does not match",
      );
    }

    if (!matches.isEmpty())
      nestSelection.call(
        this,
        matches,
        block as unknown as (s: NodeSet | Html5DocumentFragment) => void,
      );
  }
  return matches;
}

export function assertDomEncoded(
  this: SelectorAssertionsHost,
  element: unknown = null,
  { htmlVersion = null }: { htmlVersion?: string | null } = {},
  block?: (selected: NodeSet | Html5DocumentFragment) => unknown,
): unknown {
  if (element == null && this.selected == null) {
    throw new ArgumentError("Element is required when called from a nonnested assert_dom");
  }

  const content = aryJoin(
    nodeset(element ?? this.selected).map((elem) =>
      elem.children
        .toA()
        .filter((child) => child.isCdata() || (child.isText() && !child.isBlank()))
        .map((child) => child.content),
    ),
  );

  const selected = Testing.htmlDocumentFragment({ htmlVersion }).parse(content);
  return nestSelection.call(this, selected, () => {
    if (content.length === 0) {
      if (!block) throw new LocalJumpError("no block given (yield)");
      return block(selected);
    } else {
      return assertDom.call(
        this,
        ":root",
        ...((block ? [rbBlock(block)] : []) as [AssertDomBlock] | []),
      );
    }
  });
}

export const assertSelectEncoded = assertDomEncoded;

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    ActionMailer?: { Base: { deliveries: MailPart[] } };
  }
}

interface MailPart {
  parts: MailPart[];
  get(name: string): unknown;
  body(): unknown;
}

export function assertDomEmail(
  this: SelectorAssertionsHost,
  { htmlVersion = null }: { htmlVersion?: string | null } = {},
  block?: (selected: NodeSet | Html5DocumentFragment) => void,
): void {
  const deliveries = TopLevel.ActionMailer!.Base.deliveries;
  assert(deliveries.length !== 0, "No e-mail in delivery list");

  for (const delivery of deliveries) {
    for (const part of delivery.parts.length === 0 ? [delivery] : delivery.parts) {
      if (/^text\/html\W/.test(String(part.get("Content-Type") ?? ""))) {
        const root = Testing.htmlDocumentFragment({ htmlVersion }).parse(String(part.body()));
        assertDom.call(
          this,
          root,
          ":root",
          ...((block ? [rbBlock(block)] : []) as [AssertDomBlock] | []),
        );
      }
    }
  }
}

export const assertSelectEmail = assertDomEmail;

/** @internal */
export function documentRootElement(): never {
  // @nie disposition=TODO
  throw new NotImplementedError(
    "Implementing document_root_element makes " +
      "assert_dom work without needing to specify an element to select from.",
  );
}

function assertSizeMatchBang(
  size: number,
  equals: EqualityTests,
  cssSelector: string,
  message: unknown = null,
): void {
  const [min, max, count] = [equals.minimum, equals.maximum, equals.count];

  if (message == null || message === false)
    message = `Expected ${countDescription(min, max, count)} matching ${rbInspect(cssSelector)}, found ${size}`;
  if (count != null) {
    assertEqual(count, size, message as string);
  } else {
    if (min != null) assertOperator(size, ">=", min, message as string);
    if (max != null) assertOperator(size, "<=", max, message as string);
  }
}

function countDescription(min?: number, max?: number, count?: number): string | undefined {
  if (min != null && max != null && max !== min) {
    return `between ${min} and ${max} elements`;
  } else if (min != null && max != null && max === min && count != null) {
    return `exactly ${count} ${pluralizeElement(min)}`;
  } else if (min != null && !(min === 1 && max === 1)) {
    return `at least ${min} ${pluralizeElement(min)}`;
  } else if (max != null) {
    return `at most ${max} ${pluralizeElement(max)}`;
  }
}

function pluralizeElement(quantity: number): string {
  return quantity === 1 ? "element" : "elements";
}

function nestSelection<T extends NodeSet | Html5DocumentFragment, R>(
  this: SelectorAssertionsHost,
  selection: T,
  block: (selected: T) => R,
): R {
  const oldSelected = this.selected;
  this.selected = selection;
  try {
    return block(this.selected as T);
  } finally {
    this.selected = oldSelected;
  }
}

function nodeset(node: unknown): NodeSet {
  if (node instanceof XML.NodeSet) {
    return node;
  } else {
    node ??= HTML5.Document.parse();
    return new XML.NodeSet((node as { document?: unknown }).document ?? node, [node as Html5Node]);
  }
}
