import { File } from "@blazetrails/ruby-compat/file";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbObjMethod } from "@blazetrails/ruby-compat/method";
import type { Test } from "./assertions.js";

export function afterTeardown(this: Test): unknown {
  const result = rbCallSuper(this, afterTeardown);
  const check = (): void => {
    if (this.assertions === 0 && !this.isSkipped() && !this.isError()) {
      const [file, line] = rbObjMethod(this, this.name).sourceLocation() ?? [];
      warn(`Test is missing assertions: \`${this.name}\` ${file && File.expandPath(file)}:${line}`);
    }
  };
  return result instanceof Promise ? result.then(check) : check();
}

function warn(message: string): void {
  console.warn(message);
}
