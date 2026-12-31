import { Enumerable, map } from "@blazetrails/ruby-compat/enumerable";
import { include } from "@blazetrails/ruby-compat/include";
import { rbInspect } from "@blazetrails/ruby-compat/object";

export class LinkedList<T = unknown> {
  readonly head!: T;
  readonly tail!: LinkedList<T>;

  declare static EMPTY: LinkedList<never>;

  constructor(head?: T, tail: LinkedList<T> = new.target.EMPTY) {
    this.head = head as T;
    this.tail = tail;
  }

  conj<U = T>(item: T | U): LinkedList<T | U> {
    return (this.constructor as typeof LinkedList).cons<T | U>(item, this);
  }

  isEmpty(): boolean {
    return false;
  }

  equals(other: LinkedList<T>): boolean {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    let current: LinkedList<T> = this;
    while (!current.isEmpty() && !other.isEmpty()) {
      if (current.head !== other.head) return false;
      current = current.tail;
      other = other.tail;
    }
    return current.isEmpty() && other.isEmpty();
  }

  toString(): string {
    const items = map(this, (item) => String(item)).join(", ");
    return `LL(${items})`;
  }

  inspect(): string {
    const items = map(this, (item) => rbInspect(item)).join(", ");
    return `LL(${items})`;
  }

  each(block: (item: T) => void): this {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    let current: LinkedList<T> = this;
    while (!current.isEmpty()) {
      block(current.head);
      current = current.tail;
    }
    return this;
  }

  static make<T>(this: Pick<typeof LinkedList, "cons" | "empty">, ...args: T[]): LinkedList<T> {
    if (args.length === 0) return this.empty();
    return [...args].reverse().reduce<LinkedList<T>>((list, item) => {
      list = this.cons(item, list);
      return list;
    }, this.empty<T>());
  }

  static cons<T>(head: T, tail: LinkedList<T>): LinkedList<T> {
    return new this(head, tail);
  }

  static empty<T>(): LinkedList<T> {
    return this.EMPTY;
  }

  static EmptyLinkedList: typeof EmptyLinkedList;
}

include(LinkedList, Enumerable);

class EmptyLinkedList extends LinkedList<never> {
  static parent: typeof LinkedList = LinkedList;

  constructor() {
    super(undefined, undefined);
  }

  override isEmpty(): boolean {
    return true;
  }

  static override cons<T>(head: T, tail: LinkedList<T>): LinkedList<T> {
    return this.parent.cons(head, tail);
  }
}

LinkedList.EmptyLinkedList = EmptyLinkedList;
LinkedList.EMPTY = new EmptyLinkedList();
