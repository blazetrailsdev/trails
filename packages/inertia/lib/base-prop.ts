import type { ActionController } from "@blazetrails/actionpack";

export type Controller = Omit<
  InstanceType<typeof ActionController.Base>,
  "constructor" | "cookies"
>;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type PropBlock<T = unknown> = (this: any, controller: any) => T | PromiseLike<T>;

export type PropOptions = Record<string, unknown>;

export class BaseProp<T = unknown> {
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  declare readonly _type: T;
  /** @internal */
  protected _block: PropBlock<T> | null;

  constructor(props: PropOptions | PropBlock<T> | null = null, block: PropBlock<T> | null = null) {
    this._block = typeof props === "function" ? props : block;
  }

  call(controller: Controller, _options: PropOptions = {}): unknown {
    return this._block!.call(controller, controller);
  }
}
