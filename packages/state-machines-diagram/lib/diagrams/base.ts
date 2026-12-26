import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Digest } from "@blazetrails/ruby-compat/digest";
import { tally } from "@blazetrails/ruby-compat/enumerable";
import { block, except, fetch } from "@blazetrails/ruby-compat/hash";
import { JSON } from "@blazetrails/ruby-compat/json";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import {
  rbInspect,
  rbModName,
  rbModToS,
  rbObjClass,
  rbObjClassname,
} from "@blazetrails/ruby-compat/object";
import { rbEql } from "@blazetrails/ruby-compat/rb-equal";
import { rbHash } from "@blazetrails/ruby-compat/rb-hash";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { Check } from "./check.js";

/** @noRailsEquivalent PERMANENT */
export interface DiagramElement {
  key(): string | null;
  isKeyed(): boolean;
  eql(other: unknown): boolean;
  toH(): Record<string, unknown>;
}

/** @noRailsEquivalent PERMANENT */
export interface DiagramOptions {
  title?: string | null;
  version?: string | number | bigint | null;
}

/** @noRailsEquivalent PERMANENT */
export interface DiagramHash {
  type: string;
  version: string | number | bigint | null;
  checksum: string;
  data: Record<string, unknown>;
}

/** @noRailsEquivalent PERMANENT */
export interface CollectionDiff {
  added?: readonly DiagramElement[];
  removed?: readonly DiagramElement[];
  modified?: readonly { old: DiagramElement; new: DiagramElement }[];
}

export class Base {
  private static _collections: Record<string, string>;
  private static readonly _subclasses: (typeof Base)[] = [];

  readonly title: string | null;
  readonly version: string | number | bigint | null;
  private _elements: Record<string, readonly DiagramElement[]>;

  static type(): string {
    return rbModName(this)!
      .split("::")
      .at(-1)!
      .replace(/(?<=[a-z\d])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/g, "_")
      .toLowerCase();
  }

  static collections(): Record<string, string> {
    if (!Object.hasOwn(this, "_collections")) this._collections = {};
    return this._collections;
  }

  static fromH<T extends Base>(this: new (options?: DiagramOptions) => T, hash: unknown): T {
    const self = this as unknown as typeof Base;
    hash = Check.symbolize(Check.record(hash, "diagram"));
    const { type, checksum } = hash as Partial<DiagramHash>;
    const klass = self.diagramClass(type);
    if (klass !== self) return klass.fromH(hash) as T;

    const data = Check.record(
      fetch(
        hash as Record<string, unknown>,
        "data",
        block(() => {
          throw new ArgumentError("diagram hash has no :data");
        }),
      ),
      "data",
    );
    const diagram = self.restore(data, {
      version: fetch<DiagramHash["version"]>(hash as Record<string, unknown>, "version", 1),
    });
    if (checksum == null || checksum === diagram.checksum()) return diagram as T;

    throw new ArgumentError(
      `checksum mismatch: expected ${checksum}, content has ${diagram.checksum()}`,
    );
  }

  static fromJson<T extends Base>(this: new (options?: DiagramOptions) => T, json: string): T {
    return (this as unknown as typeof Base).fromH(JSON.parse(json)) as T;
  }

  /** @internal */
  private static restore(
    data: Record<string, unknown>,
    { version }: { version: DiagramHash["version"] },
  ): Base {
    const diagram = new this({ version, ...except(data, ...Object.keys(this.collections())) });
    for (const [name, add] of Object.entries(this.collections())) {
      const list = Check.list(Object.hasOwn(data, name) ? data[name] : [], name);
      for (const it of list) {
        (diagram as unknown as Record<string, (members: unknown) => unknown>)[add](
          Check.record(it, name),
        );
      }
    }
    return diagram;
  }

  /** @internal */
  protected static collection(name: string, { add }: { add: string }): void {
    if (!Base._subclasses.includes(this)) Base._subclasses.push(this);
    this.collections()[name] = add;
    Object.defineProperty(this.prototype, name, {
      configurable: true,
      get(this: Base) {
        return this._elements[name];
      },
    });
  }

  /** @internal */
  private static diagramClass(type: unknown): typeof Base {
    const klass = this === Base ? Base._subclasses.find((it) => it.type() === type) : this;
    if (klass !== undefined && klass.type() === type) return klass;

    throw new ArgumentError(
      `not a ${this === Base ? "known" : this.type()} diagram type: ${rbInspect(type)}`,
    );
  }

  constructor(options: DiagramOptions = {}) {
    rbGetKwargs(options, ["title", "version"]);
    const { title = null, version = 1 } = options;
    if (this.constructor === Base) {
      throw new NotImplementedError(`${rbObjClassname(this)} is abstract`);
    }

    this.title = Check.optionalString(title, "title");
    this.version = Check.version(version);
    this._elements = Object.fromEntries(
      Object.keys((this.constructor as typeof Base).collections()).map((it) => [
        it,
        Object.freeze([]),
      ]),
    );
  }

  content(): Record<string, unknown> {
    const content = {
      ...this.settings(),
      ...Object.fromEntries(
        Object.entries(this._elements).map(([name, list]) => [name, list.map((it) => it.toH())]),
      ),
    };
    return Object.fromEntries(Object.entries(content).filter(([, value]) => value != null));
  }

  checksum(): string {
    return Digest.SHA256.hexdigest(JSON.generate(this.content()));
  }

  toH(): DiagramHash {
    return {
      type: (this.constructor as typeof Base).type(),
      version: this.version,
      checksum: this.checksum(),
      data: this.content(),
    };
  }

  toJSON(..._args: unknown[]): string {
    return JSON.generate(this.toH());
  }

  _dump(_level?: number): never {
    throw new TypeError(`${rbObjClassname(this)} cannot be marshalled; use to_h and from_h`);
  }

  equals(other: unknown): boolean {
    return (
      other instanceof Base &&
      other.constructor === this.constructor &&
      rbEql(other.content(), this.content())
    );
  }

  eql(other: unknown): boolean {
    return this.equals(other);
  }

  hash(): number {
    return rbHash([this.constructor, this.content()]);
  }

  diff(other: this): Record<string, CollectionDiff> {
    if (!(other instanceof Base && other.constructor === this.constructor)) {
      throw new TypeError(`cannot diff ${rbObjClassname(this)} with ${rbObjClassname(other)}`);
    }

    return Object.fromEntries(
      Object.entries(this._elements)
        .map(([name, mine]): [string, CollectionDiff] => [
          name,
          this.diffCollection(
            mine,
            (other as unknown as Record<string, readonly DiagramElement[]>)[name],
          ),
        ])
        .filter(([, changes]) => Object.keys(changes).length > 0),
    );
  }

  /** @internal */
  protected settings(): Record<string, unknown> {
    return { title: this.title };
  }

  /** @internal */
  protected append<T extends DiagramElement>(name: string, element: T): T {
    if (element.isKeyed() && this._elements[name].some((it) => it.key() === element.key())) {
      throw new ArgumentError(
        `${rbModToS(rbObjClass(element)).split("::").at(-1)} ${rbInspect(element.key())} already exists`,
      );
    }

    this._elements[name] = Object.freeze([...this._elements[name], element]);
    return element;
  }

  /** @internal */
  protected replace<T extends DiagramElement>(name: string, old: DiagramElement, new_: T): T {
    this._elements[name] = Object.freeze(
      this._elements[name].map((it) => (it === old ? new_ : it)),
    );
    return new_;
  }

  /** @internal */
  protected findBang(name: string, key: string, noun: string): DiagramElement {
    Check.string(key, noun);
    const element = this._elements[name].find((it) => it.key() === key);
    if (element === undefined) throw new ArgumentError(`no ${noun} ${rbInspect(key)}`);
    return element;
  }

  /** @internal */
  private diffCollection(
    mine: readonly DiagramElement[],
    theirs: readonly DiagramElement[],
  ): CollectionDiff {
    const sample = mine[0] ?? theirs[0];
    if (sample === undefined) return {};

    const changes = sample.isKeyed()
      ? this.diffKeyed(mine, theirs)
      : this.diffUnkeyed(mine, theirs);
    return Object.fromEntries(Object.entries(changes).filter(([, list]) => list.length > 0));
  }

  /** @internal */
  private diffKeyed(
    mine: readonly DiagramElement[],
    theirs: readonly DiagramElement[],
  ): Required<CollectionDiff> {
    const mineByKey = new Map(mine.map((it) => [it.key(), it]));
    const theirsByKey = new Map(theirs.map((it) => [it.key(), it]));
    const modified = [...mineByKey]
      .filter(([key, old]) => theirsByKey.has(key) && !theirsByKey.get(key)!.eql(old))
      .map(([key, old]) => ({ old, new: theirsByKey.get(key)! }));
    return {
      added: [...except(theirsByKey, ...mineByKey.keys()).values()],
      removed: [...except(mineByKey, ...theirsByKey.keys()).values()],
      modified,
    };
  }

  /** @internal */
  private diffUnkeyed(
    mine: readonly DiagramElement[],
    theirs: readonly DiagramElement[],
  ): Pick<Required<CollectionDiff>, "added" | "removed"> {
    return { added: this.without(theirs, mine), removed: this.without(mine, theirs) };
  }

  /** @internal */
  private without(
    list: readonly DiagramElement[],
    other: readonly DiagramElement[],
  ): DiagramElement[] {
    const counts = tally(other);
    return list.filter((item) => {
      const count = counts.get(item) ?? 0;
      if (count > 0) counts.set(item, count - 1);
      return count <= 0;
    });
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Base, null, "Diagrams::Base"]]);
