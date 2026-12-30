import "../constants.operation-logger.generated.js";
import { format } from "@blazetrails/ruby-compat/kernel-format";
import { rbScanArgs } from "@blazetrails/ruby-compat/keyword-splat";
import { rbInspect, rbModName, rbObjId } from "@blazetrails/ruby-compat/object";
import type { Adapter } from "../adapter.js";
import { Wrapper } from "./wrapper.js";

export class Operation {
  readonly type: string;
  readonly args: unknown[];
  readonly kwargs: Record<string, unknown>;

  constructor(type: string, args: unknown[], kwargs: Record<string, unknown> = {}) {
    this.type = type;
    this.args = args;
    this.kwargs = kwargs;
  }
}

export class OperationLogger extends Wrapper {
  static readonly Operation: typeof Operation = Operation;

  readonly operations: Operation[];

  constructor(adapter: Adapter, operations: Operation[] | null = null) {
    super(adapter);
    this.operations = operations ?? [];
  }

  count(type: string | null = null): number {
    if (type != null) {
      return this.type(type).length;
    } else {
      return this.operations.length;
    }
  }

  type(type: string): Operation[] {
    return this.operations.filter((operation) => operation.type === type);
  }

  last(type: string): Operation | null {
    return [...this.operations].reverse().find((operation) => operation.type === type) ?? null;
  }

  /** @missingRailsCall clear — PERMANENT */
  reset(): Operation[] {
    this.operations.length = 0;
    return this.operations;
  }

  inspect(): string {
    const inspectId = format("%x", rbObjId(this) * 2);
    return `#<${rbModName(this.constructor)}:0x${inspectId} @name=${rbInspect(`:${this.name}`)}, @operations=${rbInspect(this.operations)}, @adapter=${rbInspect(this.adapter)}>`;
  }

  /** @internal */
  override async wrap(
    method: string,
    ...argsAndBlock: [...unknown[], block: () => Promise<unknown>]
  ): Promise<unknown> {
    const block = argsAndBlock.at(-1) as () => Promise<unknown>;
    const [args, kwargs] = rbScanArgs(argsAndBlock.slice(0, -1));
    this.operations.push(new Operation(method, args, kwargs));
    return await block();
  }
}
