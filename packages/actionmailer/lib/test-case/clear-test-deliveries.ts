import { Concern, extend } from "@blazetrails/activesupport";
import { ActionMailer } from "../namespaces.js";

/** @internal */
export function clearTestDeliveries(): void {
  if (ActionMailer.Base.deliveryMethod === "test") {
    ActionMailer.Base.deliveries.length = 0;
  }
}

export const ClearTestDeliveries = { clearTestDeliveries };
extend(ClearTestDeliveries, Concern);
Concern.included.call(
  ClearTestDeliveries,
  null,
  function (this: { setup(...args: unknown[]): void; teardown(...args: unknown[]): void }) {
    this.setup(":clearTestDeliveries");
    this.teardown(":clearTestDeliveries");
  },
);
