import type { RackResponse } from "@blazetrails/rack";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { Action } from "../../action.js";
import { Feature as FeatureDecorator } from "../decorators/feature.js";

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include`; the class/interface merge surfaces the mixin. */
export interface Feature extends Included<typeof Action.FeatureNameFromRoute> {}

export class Feature extends Action {
  static {
    include(this, Action.FeatureNameFromRoute);

    this.route(/^\/features\/(?<feature_name>[^\n]*)\/?(?=\n?$)/);
  }

  async get(): Promise<RackResponse> {
    if (!(await this.isFeatureExists(this.featureName()!))) {
      return this.jsonErrorResponse("featureNotFound");
    }
    const excludeGates = this.stringParam("exclude_gates")?.toLowerCase() === "true";
    const feature = new FeatureDecorator(this.flipper.get(this.featureName()!));
    return this.jsonResponse(await feature.asJson({ excludeGates }));
  }

  async delete(): Promise<RackResponse> {
    await this.flipper.remove(this.featureName()!);
    return this.jsonResponse({}, 204);
  }
}
