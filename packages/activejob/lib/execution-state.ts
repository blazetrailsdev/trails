import { useZone } from "@blazetrails/activesupport";
import { withLocale } from "@blazetrails/i18n";
import { defineModule, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { ActiveJob } from "./namespaces.js";

interface ExecutionStateJob {
  locale: string | null;
  timezone: string | null;
}

async function performNow(this: ExecutionStateJob): Promise<unknown> {
  return await withLocale(this.locale, () =>
    useZone(this.timezone, () => rbCallSuper(this, performNow)),
  );
}

export const ExecutionState = defineModule({ performNow });

ActiveJob.ExecutionState = ExecutionState;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => ExecutionState, null, "ActiveJob::ExecutionState"]]);
