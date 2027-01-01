import { type AssociationProxy, Base } from "@blazetrails/activerecord";
import { extend, include } from "@blazetrails/ruby-compat/include";
import { MacroMethods, type StateMachineMethods } from "@blazetrails/state-machines";
import "@blazetrails/state-machines-audit-trail";
import { describe, expectTypeOf, it } from "vitest";
import { RefundAudit as BillingRefundAudit } from "./billing/refund-audit.js";
import { Refundable as BillingRefundable } from "./billing/refundable.js";
import Defaulted, { RefundAudit } from "./refund-audit.js";
import { Refundable } from "./refundable.js";
import type { SubscriptionStateTransition } from "./subscription-state-transition.js";

class ApplicationRecord extends Base {
  static {
    this.primaryAbstractClass();
  }
}

class Subscription extends ApplicationRecord {
  static {
    extend(this, MacroMethods).stateMachine("state", { initial: "trial" }, (machine) => {
      machine.auditTrail({ context: "reason" });
      machine.event("activate", (event) => event.transition({ trial: "active" }));
    });
  }

  reason() {
    return "signed up";
  }
}

class PaymentAudit extends Base {
  static {
    this.attribute("to", "string");
  }
}

class Payment extends Base {
  static {
    extend(this, MacroMethods).stateMachine("status", (machine) => {
      machine.auditTrail({ class: PaymentAudit });
    });
  }
}

class Invoice extends Base {}

class ProformaInvoice extends Invoice {
  static {
    extend(this, MacroMethods).stateMachine("reviewStatus", (machine) => machine.auditTrail());
  }
}

class InvoiceReviewStatusTransition extends Base {}

class Refund extends Base {
  static {
    extend(this, MacroMethods).stateMachine("status", (machine) => {
      machine.auditTrail({ class: RefundAudit });
    });
  }
}

class Order extends Base {
  static {
    include(this, Refundable);
  }
}

class BillingRefund extends Base {
  static {
    extend(this, MacroMethods).stateMachine("status", (machine) => {
      machine.auditTrail({ class: BillingRefundAudit });
    });
  }
}

class BillingOrder extends Base {
  static {
    include(this, BillingRefundable);
  }
}

class Chargeback extends Base {
  static {
    extend(this, MacroMethods).stateMachine("status", (machine) => {
      machine.auditTrail({ class: Defaulted });
    });
    extend(this, MacroMethods).stateMachine("state", (machine) => {
      machine.auditTrail({ ownerClass: Refund });
    });
  }
}

class ChargebackStateTransition extends Base {}

class Contract extends Base {
  static {
    this.hasMany("contractStateTransitions", { className: "PaymentAudit" });
  }
}

class Lease extends Contract {
  static {
    extend(this, MacroMethods).stateMachine("state", (machine) => machine.auditTrail());
  }
}

class ContractStateTransition extends Base {}

const MACHINE_NAMES = ["status"];

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface Settlement extends StateMachineMethods<{
  name: "status";
  state: "open";
  event: "close";
}> {}
class Settlement extends Base {
  static {
    extend(this, MacroMethods).stateMachine(MACHINE_NAMES[0], (machine) => machine.auditTrail());
  }
}

class SettlementStatusTransition extends Base {}

describe("auditTrail", () => {
  it("adds the association to the default transition class", async () => {
    const subscription = new Subscription();
    expectTypeOf(subscription.subscriptionStateTransitions).toEqualTypeOf<
      AssociationProxy<SubscriptionStateTransition>
    >();
    const [transition] = await subscription.subscriptionStateTransitions;
    expectTypeOf(transition.event).toEqualTypeOf<string>();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'subscription_state_transition'
    void subscription.subscriptionStateTransition;
  });

  it("names the association after the class option", () => {
    const payment = new Payment();
    expectTypeOf(payment.paymentAudits).toEqualTypeOf<AssociationProxy<PaymentAudit>>();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'payment_status_transitions'
    void payment.paymentStatusTransitions;
  });

  it("names the default transition class after the base class and the attribute", () => {
    expectTypeOf(new ProformaInvoice().invoiceReviewStatusTransitions).toEqualTypeOf<
      AssociationProxy<InvoiceReviewStatusTransition>
    >();
  });

  it("names the default transition class after the hand-written line of a machine whose name is not a literal", () => {
    expectTypeOf(new Settlement().settlementStatusTransitions).toEqualTypeOf<
      AssociationProxy<SettlementStatusTransition>
    >();
  });

  it("names the association after an imported class", () => {
    expectTypeOf(new Refund().refundAudits).toEqualTypeOf<AssociationProxy<RefundAudit>>();
  });

  it("adds the association a concern's included hook asks for", () => {
    expectTypeOf(new Order().refundAudits).toEqualTypeOf<AssociationProxy<RefundAudit>>();
  });

  it("adds the association to the class the file imports when two share a name", () => {
    expectTypeOf(new BillingRefund().refundAudits).toEqualTypeOf<
      AssociationProxy<BillingRefundAudit>
    >();
    expectTypeOf(new BillingOrder().refundAudits).toEqualTypeOf<
      AssociationProxy<BillingRefundAudit>
    >();
    expectTypeOf<BillingRefundAudit>().not.toEqualTypeOf<RefundAudit>();
  });

  it("names the association after the class of a default import", () => {
    expectTypeOf(new Chargeback().refundAudits).toEqualTypeOf<AssociationProxy<RefundAudit>>();
  });

  it("adds nothing for an ownerClass", () => {
    const chargeback = new Chargeback();
    // @ts-expect-error the association is added to the ownerClass
    void chargeback.chargebackStateTransitions;
    expectTypeOf<ChargebackStateTransition>().toExtend<Base>();
  });

  it("leaves an association the superclass declares as it is", () => {
    expectTypeOf(new Lease().contractStateTransitions).toEqualTypeOf<
      AssociationProxy<PaymentAudit>
    >();
    expectTypeOf<ContractStateTransition>().toExtend<Base>();
  });

  it("takes the transition class itself, never its name", () => {
    extend(class extends Base {}, MacroMethods).stateMachine((machine) => {
      // @ts-expect-error Ruby raises RuntimeError: :class option must be a class (not a string).
      machine.auditTrail({ class: "PaymentAudit" });
    });
  });
});
