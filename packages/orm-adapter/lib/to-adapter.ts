import type { Base } from "./base.js";
import { OrmAdapter } from "./orm-adapter.js";

type AdapterHost = { OrmAdapter: new (klass: unknown) => Base; _toAdapter?: Base };

export const ToAdapter = {
  toAdapter(this: AdapterHost): Base {
    if (!Object.hasOwn(this, "_toAdapter") || this._toAdapter == null) {
      this._toAdapter = new this.OrmAdapter(this);
    }
    return this._toAdapter;
  },
};

OrmAdapter.ToAdapter = ToAdapter;
