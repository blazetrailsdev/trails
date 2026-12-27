import { rbProcArity } from "@blazetrails/ruby-compat/method";

type BufferBlock = () => unknown;

export interface CaptureContext {
  withOutputBuffer(buf: null, block: BufferBlock): object | string | Promise<object | string>;
}

export type CaptureBlock = (...args: Block[]) => unknown;

export class Capture {
  private readonly context: CaptureContext;
  private readonly block: CaptureBlock | NullBlock;
  private _head?: Block | BlockWithoutArguments;
  private _body?: Block;

  constructor(context: CaptureContext, block: CaptureBlock | null = null) {
    this.context = context;
    this.block = block ?? new NullBlock();
  }

  async capture(): Promise<[head: string, body: string]> {
    if (rbProcArity(this.block) > 0) {
      await (this.block as NullBlock).call(null, ...this.blockArguments());
    }

    return [await this.head().content(), await this.body().content()];
  }

  /** @internal */
  private blockArguments(): Block[] {
    return ([this.head(), this.body()] as Block[]).slice(0, rbProcArity(this.block));
  }

  /** @internal */
  private body(): Block {
    return (this._body ??= new Block(this.context));
  }

  /** @internal */
  private head(): Block | BlockWithoutArguments {
    return (this._head ??=
      rbProcArity(this.block) < 1
        ? new BlockWithoutArguments(this.context, this.block as BufferBlock)
        : new Block(this.context));
  }
}

export class BlockWithoutArguments {
  private readonly context: CaptureContext;
  private readonly block: BufferBlock;

  constructor(context: CaptureContext, block: BufferBlock) {
    this.context = context;
    this.block = block;
  }

  async content(): Promise<string> {
    return `${(await this.context.withOutputBuffer(null, this.block)).toString()}`;
  }
}

export class Block {
  private readonly context: CaptureContext;
  private readonly _content: string[];

  constructor(context: CaptureContext) {
    this.context = context;
    this._content = [];
  }

  async append(block: BufferBlock): Promise<null> {
    this._content.push(`${(await this.context.withOutputBuffer(null, block)).toString()}`);
    return null;
  }

  async content(): Promise<string> {
    return this._content.join("");
  }
}

export class NullBlock {
  arity(): number {
    return 1;
  }

  call(..._args: unknown[]): void {}
}
