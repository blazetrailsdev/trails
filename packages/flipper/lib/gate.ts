import { rbInspect, rbModName, rbObjId } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import type { FeatureCheckContext } from "./feature-check-context.js";

export class Gate {
  constructor(_options: object = {}) {}

  get name(): string {
    throw new RuntimeError("Not implemented");
  }

  get key(): string {
    throw new RuntimeError("Not implemented");
  }

  get dataType(): string {
    throw new RuntimeError("Not implemented");
  }

  isEnabled(_value: unknown): boolean {
    throw new RuntimeError("Not implemented");
  }

  isOpen(_context: FeatureCheckContext): boolean | Promise<boolean> {
    return false;
  }

  isProtects(_actor: unknown): boolean {
    return false;
  }

  wrap(actor: unknown): unknown {
    return actor;
  }

  inspect(): string {
    const attributes = [
      `name=${rbInspect(`:${this.name}`)}`,
      `key=${rbInspect(`:${this.key}`)}`,
      `data_type=${rbInspect(`:${this.dataType}`)}`,
    ];
    return `#<${rbModName(this.constructor) ?? ""}:${rbObjId(this)} ${attributes.join(", ")}>`;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Gate, null, "Flipper::Gate"]]);
