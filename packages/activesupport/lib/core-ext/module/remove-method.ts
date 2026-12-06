import type { rbCModule } from "@blazetrails/ruby-compat/include";
import { rbModMethodDefined, rbModUndefMethod } from "@blazetrails/ruby-compat/object";

type Module = { prototype: object };

export function removePossibleMethod(
  this: Module | InstanceType<typeof rbCModule> | object,
  method: string,
): void {
  if (rbModMethodDefined(this, method)) {
    if ("undefMethod" in this) this.undefMethod(method);
    else rbModUndefMethod(this, method);
  }
}

export function removePossibleSingletonMethod(this: Module, method: string): void {
  removePossibleMethod.call({ prototype: this }, method);
}
