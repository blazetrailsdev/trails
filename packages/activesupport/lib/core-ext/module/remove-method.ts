import { rbModMethodDefined, rbModUndefMethod } from "@blazetrails/ruby-compat/object";

type Module = { prototype: object };

export function removePossibleMethod(this: Module | object, method: string): void {
  if (rbModMethodDefined(this, method)) {
    rbModUndefMethod(this, method);
  }
}

export function removePossibleSingletonMethod(this: Module, method: string): void {
  removePossibleMethod.call({ prototype: this }, method);
}
