import type { Base } from "@blazetrails/activerecord";
import { defineModule, extend, included } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";
import { RefundAudit } from "./refund-audit.js";

export const Refundable = defineModule({
  [included](base: typeof Base) {
    extend(base, MacroMethods).stateMachine("refundStatus", (machine) => {
      machine.auditTrail({ class: RefundAudit });
    });
  },
});
