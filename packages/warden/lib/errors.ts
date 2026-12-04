import { Enumerable } from "@blazetrails/ruby-compat/enumerable";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { include } from "@blazetrails/ruby-compat/include";
import { rbFSend, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { isEmpty } from "@blazetrails/ruby-compat/ruby-empty";
import { Warden } from "./namespaces.js";

/* eslint-disable @typescript-eslint/no-unsafe-declaration-merging */
export interface Errors {
  toA(): unknown[][];
}

export class Errors {
  /** @internal */
  private _errors?: Hash<string, unknown[]>;

  clearBang(): Hash<string, unknown[]> {
    this.errors().clear();
    return this.errors();
  }

  add(fieldName: string, message: unknown): unknown[] {
    const errors = this.errors();
    let list = errors.get(fieldName);
    if (list == null) errors.set(fieldName, (list = []));
    list.push(message);
    return list;
  }

  fullMessages(): unknown[] {
    return [...this.errors()].reduce<unknown[]>((list, pair) => {
      return list.concat(pair[1]);
    }, []);
  }

  on(fieldName: string): unknown[] | null {
    const errorsForField = this.errors().get(fieldName);
    return this.isBlank(errorsForField) ? null : errorsForField!;
  }

  each(block: (v: unknown[]) => unknown): void {
    for (const [, v] of this.errors()) {
      if (this.isBlank(v)) continue;
      block(v);
    }
  }

  isEmpty(): boolean {
    return this.toA().length === 0;
  }

  methodMissing(meth: string, ...args: unknown[]): unknown {
    return rbFSend(this.errors(), meth, ...args);
  }

  /** @internal */
  private errors(): Hash<string, unknown[]> {
    return (this._errors ??= new Hash());
  }

  /** @internal */
  private isBlank(thing: unknown): boolean {
    return thing == null || thing === "" || (rbObjRespondTo(thing, "empty?") && isEmpty(thing));
  }
}
/* eslint-enable @typescript-eslint/no-unsafe-declaration-merging */

include(Errors, Enumerable);

Warden.Errors = Errors;
