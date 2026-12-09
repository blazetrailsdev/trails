import { block } from "@blazetrails/ruby-compat/hash";
import { TaskLib } from "@blazetrails/rake";
import type { DSL } from "@blazetrails/rake";
import type { Pathname } from "@blazetrails/ruby-compat/pathname";

import { Pagy } from "../pagy.js";

export class SyncTask extends TaskLib {
  constructor(resource: string, destination: string | Pathname, ...targets: string[]) {
    super();
    const self = this as unknown as typeof DSL;
    self.namespace("pagy", () => {
      self.namespace("sync", () => {
        self.desc(`Sync ${resource}`);
        self.task(
          resource,
          block(() => {
            Pagy.sync(resource, destination, ...targets);
          }),
        );
      });
    });
  }
}

Pagy.SyncTask = SyncTask;
