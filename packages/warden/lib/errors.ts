import { Enumerable } from "@blazetrails/ruby-compat/enumerable";
import { include } from "@blazetrails/ruby-compat/include";
import { isEmpty } from "@blazetrails/ruby-compat/ruby-empty";
import { rbFSend, rbObjRespondTo } from "@blazetrails/ruby-compat/object";

/* eslint-disable @typescript-eslint/no-unsafe-declaration-merging */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Errors extends Pick<Enumerable<unknown[]>, "toA"> {}

export class Errors {
  /** @internal */
  private _errors?: Record<string, unknown[]>;

  clearBang(): void {
    const errors = this.errors();
    for (const k of Object.keys(errors)) delete errors[k];
  }

  add(fieldName: string, message: unknown): unknown[] {
    const errors = this.errors();
    const list = (errors[fieldName] ??= []);
    list.push(message);
    return list;
  }

  fullMessages(): unknown[] {
    return Object.entries(this.errors()).reduce<unknown[]>(
      (list, pair) => [...list, ...pair[1]],
      [],
    );
  }

  on(fieldName: string): unknown[] | null {
    const errorsForField = this.errors()[fieldName];
    return this.isBlank(errorsForField) ? null : errorsForField;
  }

  each(block: (v: unknown[]) => void): unknown[] {
    return Object.entries(this.errors()).map(([_k, v]) => {
      if (this.isBlank(v)) return;
      return block(v);
    });
  }

  isEmpty(): boolean {
    return (this.toA() as unknown as unknown[]).length === 0;
  }

  methodMissing(meth: string, ...args: unknown[]): unknown {
    return rbFSend(this.errors(), meth, ...args);
  }

  /** @internal */
  private errors(): Record<string, unknown[]> {
    return (this._errors ??= {});
  }

  /** @internal */
  private isBlank(thing: unknown): boolean {
    return thing == null || thing === "" || (rbObjRespondTo(thing, "isEmpty") && isEmpty(thing));
  }
}
/* eslint-enable @typescript-eslint/no-unsafe-declaration-merging */

include(Errors, Enumerable);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Errors, null, "Warden::Proxy::Errors"]]);
