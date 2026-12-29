import { include, type Included } from "@blazetrails/ruby-compat/include";
import { Chainable, chainableProxy, type Operations, type Options } from "./chainable.js";
import { ImageProcessing } from "./namespaces.js";
import { Pipeline } from "./pipeline.js";

export interface Builder extends Included<typeof Chainable>, Operations {
  [operation: string]: unknown;
}

export class Builder {
  readonly options: Options;

  constructor(options: Options) {
    this.options = options;
  }

  callBang(callOptions: { save?: boolean } = {}): Promise<unknown> {
    return this.instrument(() => new Pipeline(this.pipelineOptions()).call(callOptions));
  }

  /** @internal */
  private async instrument(block: () => Promise<unknown>): Promise<unknown> {
    if (!this.options.instrumenter) return block();

    let result: unknown = null;
    let pending: Promise<unknown> | undefined;
    await this.options.instrumenter({ ...this.pipelineOptions() }, () => {
      pending = block().then((value) => (result = value));
      return pending;
    });
    await pending;
    return result;
  }

  /** @internal */
  private pipelineOptions(): Options {
    const { instrumenter: _instrumenter, ...options } = this.options;
    return options;
  }
}

include(Builder, Chainable);
chainableProxy(Builder.prototype);
ImageProcessing.Builder = Builder;
