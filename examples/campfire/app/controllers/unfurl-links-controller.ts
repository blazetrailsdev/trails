import { seconds } from "@blazetrails/activesupport";
import { Timeout } from "@blazetrails/ruby-compat";
import { Trails } from "@blazetrails/trailties";
import { Metadata } from "../models/opengraph/metadata.ts";
import { ApplicationController } from "./application-controller.ts";

export class UnfurlLinksController extends ApplicationController {
  static readonly DEADLINE = seconds(10);

  async create(): Promise<void> {
    let opengraph: Metadata | null;
    if ((opengraph = await this.unfurl(this.urlParam()))) {
      await this.render({ json: opengraph });
    } else {
      await this.head(":no_content");
    }
  }

  private urlParam(): string {
    return this.params.require("url") as string;
  }

  /** @missingRailsArgs timeout — PERMANENT */
  private async unfurl(url: string): Promise<Metadata | null> {
    try {
      return await Timeout.timeout(
        UnfurlLinksController.DEADLINE.inSeconds(),
        null,
        null,
        async () => {
          const opengraph = await Metadata.fromUrl(url);
          return (await opengraph.isValid()) ? opengraph : null;
        },
      );
    } catch (e) {
      if (!(e instanceof Timeout.Error)) throw e;
      Trails.logger!.warn(
        `Gave up unfurling ${url} after ${UnfurlLinksController.DEADLINE.inspect()}`,
      );
      return null;
    }
  }
}
