import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { QueueAdapters } from "../namespaces.js";

export class AbstractAdapter {
  enqueue(_job: unknown): Promise<unknown> | unknown {
    throw new NotImplementedError();
  }

  enqueueAt(_job: unknown, _timestamp: unknown): Promise<unknown> | unknown {
    throw new NotImplementedError();
  }
}
QueueAdapters.AbstractAdapter = AbstractAdapter;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => AbstractAdapter, null, "ActiveJob::QueueAdapters::AbstractAdapter"]]);
