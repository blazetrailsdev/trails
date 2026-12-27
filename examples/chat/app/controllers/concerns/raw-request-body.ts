import type { ActionController } from "@blazetrails/actionpack";
import { defineModule } from "@blazetrails/activesupport";
import { binaryString } from "@blazetrails/ruby-compat/io";
import { forceEncoding } from "@blazetrails/ruby-compat/string/force-encoding";

export const RawRequestBody = defineModule({}, undefined, {
  /** @internal */
  async rawRequestBody(this: ActionController.Base): Promise<string> {
    const body = this.request.body as {
      rewind(): unknown;
      read(): Promise<string | Uint8Array> | string | Uint8Array;
    };
    try {
      await body.rewind();
      const raw = forceEncoding(await body.read(), "UTF-8");
      return typeof raw === "string" ? raw : binaryString(raw);
    } finally {
      await body.rewind();
    }
  },
});
