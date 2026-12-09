import { ActionCable } from "@blazetrails/actioncable";
import type { Base as Server } from "@blazetrails/actioncable/server/base";
import type { SafeBuffer } from "@blazetrails/activesupport";
import { Pathname } from "@blazetrails/ruby-compat";
import type { ViewHost } from "../../lib/trails-ext/view-host.ts";

export const CableHelper = {
  scriptAwareActionCableMetaTag(this: ViewHost & { request: { scriptName: string } }): SafeBuffer {
    return this.tag().meta({
      name: "action-cable-url",
      content: new Pathname(this.request.scriptName)
        .join(new Pathname((ActionCable.server() as Server).config.mountPath as string))
        .toString(),
    });
  },
};
