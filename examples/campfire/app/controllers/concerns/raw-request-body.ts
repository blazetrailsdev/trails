import type { ActionController } from "@blazetrails/actionpack";

export const RawRequestBody = {
  async rawRequestBody(this: ActionController.Base): Promise<string> {
    const body = this.request.body as { rewind(): unknown; read(): Promise<string> | string };
    try {
      await body.rewind();
      return await body.read();
    } finally {
      await body.rewind();
    }
  },
};
