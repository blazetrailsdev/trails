import { Files, type RackResponse } from "@blazetrails/rack";
import { Action } from "../action.js";

export class File extends Action {
  static {
    this.route(/(images|css|js)\/[^\n]*(?=\n?$)/);
  }

  async get(): Promise<RackResponse> {
    const klass = Files;
    return await new klass(this.publicPath().toString()).call(this.request.env);
  }
}
