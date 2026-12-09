import { defineModule, included } from "@blazetrails/activesupport";
import { compactBlank } from "@blazetrails/activesupport/hash-utils";
import type { ActionController } from "@blazetrails/actionpack";
import { Current } from "../../models/current.ts";

export const SetCurrentRequest = defineModule(
  {
    [included](base: typeof ActionController.Base): void {
      /** @inventedArm account — PERMANENT */
      base.beforeAction(async function (this: ActionController.Base) {
        Current.request = this.request;
        await Current.account();
      });
    },
  },
  undefined,
  {
    get defaultUrlOptions(): Record<string, unknown> {
      return compactBlank({
        host: Current.requestHost,
        port: (Current.request as unknown as { optionalPort?: number | null } | null | undefined)
          ?.optionalPort,
        protocol: Current.requestProtocol,
      });
    },
  },
);
