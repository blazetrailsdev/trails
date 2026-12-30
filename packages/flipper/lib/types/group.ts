import { rbIseqMinMaxArity, rbIseqParameters } from "@blazetrails/ruby-compat/method";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { Type } from "../type.js";

export interface GroupResolver {
  group(name: string): Group;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type GroupBlock = (actor: any, context: any) => unknown;

export class Group extends Type<string> {
  static override wrap<T>(
    this: new (value: never) => T,
    groupOrName: unknown,
    resolver: GroupResolver = TopLevel.Flipper!,
  ): T {
    if (groupOrName instanceof this) return groupOrName;
    return resolver.group(
      isSymbol(groupOrName) ? symbolToS(groupOrName) : (groupOrName as string),
    ) as T;
  }

  readonly name: string;

  /** @internal */
  private _block: GroupBlock;
  /** @internal */
  private _singleArgument: boolean;

  constructor(name: string, block?: GroupBlock) {
    super();
    this.name = name;
    this._value = this.name;

    if (block) {
      this._block = block;
      this._singleArgument = this.isCallWithNoContext(this._block);
    } else {
      this._block = (_actor, _context) => false;
      this._singleArgument = false;
    }
  }

  isMatch(actor: unknown, context: unknown): unknown {
    if (this._singleArgument) {
      return (this._block as (actor: unknown) => unknown)(actor);
    } else {
      return this._block(actor, context);
    }
  }

  static readonly NO_PARAMS_IN_RUBY_3: readonly (readonly [string])[] = [[":req"], [":rest"]];

  /** @missingRailsArgs abs — PERMANENT */
  isCallWithNoContext(block: GroupBlock): boolean {
    if (rbEqual(rbIseqParameters(block), Group.NO_PARAMS_IN_RUBY_3)) return true;

    const [min, max] = rbIseqMinMaxArity(block);
    return Math.abs(max === Infinity ? -min - 1 : min) === 1;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Group, null, "Flipper::Types::Group"]]);
