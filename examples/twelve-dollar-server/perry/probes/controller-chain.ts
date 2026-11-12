import { ActionController } from "@blazetrails/actionpack";
import { Concern, extend, include, type Included } from "@blazetrails/activesupport";

type ConcernShape = {
  included(base: null, block: (this: never) => void): void;
  classMethods(block: (mod: Record<string, unknown>) => void): void;
};

export const Auth: { guard(): void } = {
  guard(): void {},
};
extend(Auth, Concern);
(Auth as unknown as ConcernShape).included(null, function (this: typeof ActionController.API) {
  this.beforeAction("guard");
});
(Auth as unknown as ConcernShape).classMethods((mod) => {
  mod.allowAnon = function (this: typeof ActionController.API, options = {}) {
    this.skipBeforeAction("guard", options);
  };
});

// eslint-disable-next-line @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unsafe-declaration-merging
export interface AppCtl extends Included<typeof Auth> {}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class AppCtl extends ActionController.API {
  declare static allowAnon: (options?: { only?: string | string[] }) => void;
  static {
    include(this, Auth);
    this.wrapParameters(false);
    this.rescueFrom(Error, { with: "boom" });
  }
  protected async boom(): Promise<void> {}
}
console.log(`[cc] AppCtl=${AppCtl.name}`);

class LeafCtl extends AppCtl {
  static {
    this.allowAnon();
  }
  async show(): Promise<void> {}
}
console.log(`[cc] LeafCtl=${LeafCtl.name} path=${String(LeafCtl.controllerPath)}`);
console.log(`[cc] ok`);
