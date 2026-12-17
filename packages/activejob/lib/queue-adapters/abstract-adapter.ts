import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { rtest } from "@blazetrails/ruby-compat/object";
import { QueueAdapters } from "../namespaces.js";

export class AbstractAdapter {
  /** @internal */
  declare protected _stopping: unknown;

  get stopping(): unknown {
    return this._stopping;
  }
  set stopping(value: unknown) {
    this._stopping = value;
  }

  enqueue(_job: unknown): Promise<unknown> | unknown {
    throw new NotImplementedError();
  }

  enqueueAt(_job: unknown, _timestamp: unknown): Promise<unknown> | unknown {
    throw new NotImplementedError();
  }

  isStopping(): unknown {
    return rtest(this.stopping);
  }
}
QueueAdapters.AbstractAdapter = AbstractAdapter;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => AbstractAdapter, null, "ActiveJob::QueueAdapters::AbstractAdapter"]]);
