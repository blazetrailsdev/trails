import { ActionController } from "@blazetrails/actionpack";
import { include } from "@blazetrails/ruby-compat/include";
import { Controller } from "../../../../lib/controller.js";
import { Recording } from "../models/recording.js";

export class RecordingsController extends ActionController.Base {
  declare page: unknown;
  declare setPageAndExtractPortionFrom: (typeof Controller)["setPageAndExtractPortionFrom"];
  declare currentPageFrom: (typeof Controller)["currentPageFrom"];
  declare isGearedPage: (typeof Controller)["isGearedPage"];
  declare currentPageParam: (typeof Controller)["currentPageParam"];

  async index(): Promise<void> {
    this.setPageAndExtractPortionFrom(Recording.all(), { perPage: this.params.get("per_page") });
    if (await this.isStale(undefined, { etag: "placeholder" })) {
      await this.render({
        json: await (this.page as { records(): { toArray(): Promise<unknown[]> } })
          .records()
          .toArray(),
      });
    }
  }

  async unpaged(): Promise<void> {
    this.page = "not a geared pagination page";
    if (await this.isStale(undefined, { etag: "placeholder" })) await this.head("ok");
  }
}
include(RecordingsController, Controller);
