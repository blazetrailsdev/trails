import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { Enumerable } from "@blazetrails/ruby-compat/enumerable";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { include, rbObjDup } from "@blazetrails/ruby-compat/include";
import { IndexError } from "@blazetrails/ruby-compat/index-error";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import type { Machine } from "./machine.js";
import { Matcher, WhitelistMatcher } from "./matcher.js";
import type { StateName } from "./namespaces.js";
import { OptionsValidator } from "./options-validator.js";
import { symInspect } from "./sym-inspect.js";

/** @noRailsEquivalent PERMANENT */
export interface Node<B> {
  machine: Machine;
  readonly name: StateName;
  context(block: B): unknown;
}

/** @noRailsEquivalent PERMANENT */
export interface NodeContext<B> {
  nodes: Matcher;
  block: B;
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface NodeCollection<T extends Node<B>, B> extends Enumerable<T, NodeCollection<T, B>> {}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export class NodeCollection<T extends Node<B>, B extends (node: never) => unknown = any> {
  private _machine: Machine;
  protected _nodes: T[];
  private _indexNames: string[];
  private _stringKeys: string[];
  private _indices: Record<string, Hash<unknown, T>>;
  private _defaultIndex: string | undefined;
  private _contexts: NodeContext<B>[];

  constructor(
    machine: Machine,
    options: { index?: string | string[]; stringKeys?: string | string[] } = {},
  ) {
    OptionsValidator.assertValidKeysBang(options, "index", "stringKeys");
    options = { index: "name", ...options };

    this._machine = machine;
    this._nodes = [];
    this._indexNames = rbFArray(options.index) as string[];
    this._stringKeys = rbFArray(
      Object.hasOwn(options, "stringKeys") ? options.stringKeys : this._indexNames,
    ) as string[];
    const unknown = this._stringKeys.filter((name) => !this._indexNames.includes(name));
    if (unknown.length > 0) {
      throw new ArgumentError(`Invalid stringKeys: ${symInspect(unknown)} not in the indices`);
    }

    this._indices = {};
    for (const name of this._indexNames) {
      this._indices[name] = new Hash();
      if (this._stringKeys.includes(name)) this._indices[`${name}ToS`] = new Hash();
    }
    this._defaultIndex = this._indexNames[0];
    this._contexts = [];
  }

  initializeCopy(_orig: this): void {
    const nodes = this._nodes;
    const contexts = this._contexts;
    this._nodes = [];
    this._contexts = [];
    this._indices = Object.fromEntries(
      Object.keys(this._indices).map((name) => [name, new Hash<unknown, T>()]),
    );

    this.concat(nodes.map((n) => rbObjDup(n)));

    this._contexts = [...contexts];
  }

  get machine(): Machine {
    return this._machine;
  }

  set machine(newMachine: Machine) {
    this._machine = newMachine;
    this.each((node) => {
      node.machine = newMachine;
    });
  }

  get length(): number {
    return this._nodes.length;
  }

  keys(indexName: string | undefined = this._defaultIndex): unknown[] {
    return [...this.index(indexName).keys()];
  }

  context(nodes: readonly unknown[], block: B): NodeContext<B> {
    const context = {
      nodes: nodes[0] instanceof Matcher ? nodes[0] : new WhitelistMatcher(nodes),
      block,
    };
    this._contexts.push(context);

    this.each((node) => this.evalContext(context, node));
    return context;
  }

  /** @noRailsEquivalent PERMANENT */
  append(node: T): this {
    this._nodes.push(node);
    for (const name of this._indexNames) this.addToIndex(name, this.value(node, name), node);
    for (const context of this._contexts) this.evalContext(context, node);
    return this;
  }

  concat(nodes: readonly T[]): readonly T[] {
    for (const node of nodes) this.append(node);
    return nodes;
  }

  update(node: T): void {
    for (const name of this._indexNames) this.updateIndex(name, node);
  }

  each(block: (node: T) => void): this {
    this._nodes.forEach((node) => block(node));
    return this;
  }

  at(index: number): T | null {
    return this._nodes.at(index) ?? null;
  }

  /** @noRailsEquivalent PERMANENT */
  get(key: unknown, indexName: string | undefined = this._defaultIndex): T | null {
    return (
      this.index(indexName).get(key ?? null) ??
      (this.isStringKey(indexName!, key) ? this.index(`${indexName}ToS`).get(String(key)) : null) ??
      null
    );
  }

  fetch(key: unknown, indexName: string | undefined = this._defaultIndex): T {
    const node = this.get(key, indexName);
    if (node === null) throw new IndexError(`${symInspect(key)} is an invalid ${indexName}`);
    return node;
  }

  /** @internal */
  protected index(name: string | undefined): Hash<unknown, T> {
    if (Object.keys(this._indices).length === 0) throw new ArgumentError("No indices configured");
    if (name === undefined || !Object.hasOwn(this._indices, name)) {
      throw new ArgumentError(`Invalid index: ${symInspect(name)}`);
    }
    return this._indices[name];
  }

  /** @internal */
  protected value(node: T, attribute: string): unknown {
    return (node as unknown as Record<string, unknown>)[attribute] ?? null;
  }

  /** @internal */
  protected isStringKey(name: string, key: unknown): boolean {
    return key != null && this._stringKeys.includes(name);
  }

  /** @internal */
  protected addToIndex(name: string, key: unknown, node: T): void {
    this.index(name).set(key, node);
    if (this.isStringKey(name, key)) this.index(`${name}ToS`).set(String(key), node);
  }

  /** @internal */
  protected removeFromIndex(name: string, key: unknown): void {
    this.index(name).delete(key);
    if (this.isStringKey(name, key)) this.index(`${name}ToS`).delete(String(key));
  }

  /** @internal */
  protected updateIndex(name: string, node: T): void {
    const index = this.index(name);
    const oldKey = index.key(node);
    const newKey = this.value(node, name);
    if (rbEqual(oldKey, newKey)) return;

    this.removeFromIndex(name, oldKey);
    this.addToIndex(name, newKey, node);
  }

  /** @internal */
  protected evalContext(context: NodeContext<B>, node: T): void {
    if (context.nodes.matches(node.name)) node.context(context.block);
  }
}
include(NodeCollection, Enumerable);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => NodeCollection, null, "StateMachines::NodeCollection"]]);
