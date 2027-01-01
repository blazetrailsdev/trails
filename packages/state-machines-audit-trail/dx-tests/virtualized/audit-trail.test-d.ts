import { type AssociationProxy, Base } from "@blazetrails/activerecord";
import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";
import "@blazetrails/state-machines-audit-trail";
import { describe, expectTypeOf, it } from "vitest";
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

  it("takes the transition class itself, never its name", () => {
    extend(class extends Base {}, MacroMethods).stateMachine((machine) => {
      // @ts-expect-error Ruby raises RuntimeError: :class option must be a class (not a string).
      machine.auditTrail({ class: "PaymentAudit" });
    });
  });
});
