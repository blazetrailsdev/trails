import { beforeEach, describe, expect, it } from "vitest";
import "../test-helper.js";
import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";

describe("ModernCallbackApiTest", () => {
  let model: any;
  let workflow: any;

  beforeEach(() => {
    model = class {
      [key: string]: any;
      submittedAt: any = null;
      approvedAt: any = null;
      rejectedAt: any = null;
      publishedAt: any = null;
      callbackLog: any = null;
      static {
        extend(this, MacroMethods);
        (this as any).stateMachine("status", { initial: "draft" }, (machine: any) => {
          machine.event("submit", (event: any) => event.transition({ draft: "pending" }));
          machine.event("approve", (event: any) => event.transition({ pending: "approved" }));
          machine.event("reject", (event: any) => event.transition({ pending: "rejected" }));
          machine.event("publish", (event: any) => event.transition({ approved: "published" }));
          machine.beforeTransition({ from: "draft", to: "pending", do: "validateSubmission" });
          machine.beforeTransition({
            from: "pending",
            to: "approved",
            if: "isMeetsCriteria",
            do: "validateApproval",
          });
          machine.beforeTransition((object: any, transition: any) => {
            switch ([transition.fromName, transition.toName, transition.event].join(" ")) {
              case "draft pending submit":
                object.submittedAt = Date.now();
                object.callbackLog.push("submitting for review");
                break;
              case "pending approved approve":
                object.approvedAt = Date.now();
                object.callbackLog.push("approving submission");
                break;
              case "pending rejected reject":
                object.rejectedAt = Date.now();
                object.callbackLog.push("rejecting submission");
                break;
              case "approved published publish":
                object.publishedAt = Date.now();
                object.callbackLog.push("publishing content");
                break;
              default:
                object.callbackLog.push(
                  `transition: ${transition.from} -> ${transition.to} via ${transition.event}`,
                );
            }
          });
          machine.afterTransition("notifyStakeholders", (object: any, transition: any) =>
            object.callbackLog.push(
              (() => {
                if (transition.toName === "published") {
                  return "sending publication notifications";
                }
                if (transition.toName === "rejected") {
                  return "sending rejection notifications";
                }
                return `status changed to ${transition.toName}`;
              })(),
            ),
          );
          machine.aroundTransition(
            { from: "pending", on: ["approve", "reject"] },
            async (object: any, _transition: any, block: any) => {
              object.callbackLog.push("starting review process");
              const startTime: any = Date.now();
              await block();
              const duration = (Date.now() - startTime) / 1000;
              return object.callbackLog.push(`review completed in ${duration.toFixed(2)} seconds`);
            },
          );
        });
      }
      constructor() {
        this.callbackLog = [];
        this.initializeStateMachines?.();
      }
      validateSubmission() {
        return this.callbackLog.push("validating submission");
      }
      isMeetsCriteria() {
        this.callbackLog.push("checking approval criteria");
        return true;
      }
      validateApproval() {
        return this.callbackLog.push("validating approval");
      }
      notifyStakeholders() {
        return this.callbackLog.push("notifying stakeholders");
      }
    };
    workflow = new model();
  });

  it("should support modern keyword arguments", async () => {
    expect(workflow.status).toEqual("draft");
    expect(workflow.callbackLog).toHaveLength(0);
    await workflow.submit();
    expect(workflow.status).toEqual("pending");
    expect(workflow.callbackLog).toContain("validating submission");
    expect(workflow.callbackLog).toContain("submitting for review");
    expect(workflow.callbackLog).toContain("notifying stakeholders");
    expect(workflow.callbackLog).toContain("status changed to pending");
    expect(workflow.submittedAt).not.toBeNull();
  });

  it("should support pattern matching in callbacks", async () => {
    await workflow.submit();
    await workflow.approve();
    expect(workflow.status).toEqual("approved");
    expect(workflow.callbackLog).toContain("checking approval criteria");
    expect(workflow.callbackLog).toContain("validating approval");
    expect(workflow.callbackLog).toContain("approving submission");
    expect(workflow.callbackLog).toContain("starting review process");
    expect(
      workflow.callbackLog.some((log: any) => log.startsWith("review completed in")),
    ).toBeTruthy();
    expect(workflow.approvedAt).not.toBeNull();
  });

  it("should support mixed callback styles", async () => {
    await workflow.submit();
    await workflow.approve();
    await workflow.publish();
    expect(workflow.status).toEqual("published");
    expect(workflow.callbackLog).toContain("publishing content");
    expect(workflow.callbackLog).toContain("sending publication notifications");
    expect(workflow.publishedAt).not.toBeNull();
  });

  it("should maintain backward compatibility with legacy callbacks", async () => {
    const model: any = class {
      [key: string]: any;
      callbackLog: any = null;
      static {
        extend(this, MacroMethods);
        (this as any).stateMachine("status", { initial: "draft" }, (machine: any) => {
          machine.event("submit", (event: any) => event.transition({ draft: "pending" }));
          machine.beforeTransition("logBeforeAny");
          machine.beforeTransition({ draft: "pending", do: "logSubmit" });
          machine.beforeTransition({ on: "submit", do: ["logEventSubmit"] });
          machine.beforeTransition({
            from: "draft",
            to: "pending",
            if: "shouldLog",
            do: "logConditional",
          });
        });
      }
      constructor() {
        this.callbackLog = [];
        this.initializeStateMachines?.();
      }
      logBeforeAny() {
        return this.callbackLog.push("before any");
      }
      logSubmit() {
        return this.callbackLog.push("submit transition");
      }
      logEventSubmit() {
        return this.callbackLog.push("submit event");
      }
      logConditional() {
        return this.callbackLog.push("conditional callback");
      }
      shouldLog() {
        return true;
      }
    };
    const workflow: any = new model();
    await workflow.submit();
    expect(workflow.status).toEqual("pending");
    expect(workflow.callbackLog).toContain("before any");
    expect(workflow.callbackLog).toContain("submit transition");
    expect(workflow.callbackLog).toContain("submit event");
    expect(workflow.callbackLog).toContain("conditional callback");
  });

  it("should support block only callbacks", async () => {
    const model: any = class {
      [key: string]: any;
      callbackLog: any = null;
      static {
        extend(this, MacroMethods);
        (this as any).stateMachine("status", { initial: "draft" }, (machine: any) => {
          machine.event("submit", (event: any) => event.transition({ draft: "pending" }));
          machine.beforeTransition((object: any) => object.callbackLog.push("block only callback"));
        });
      }
      constructor() {
        this.callbackLog = [];
        this.initializeStateMachines?.();
      }
    };
    const workflow: any = new model();
    await workflow.submit();
    expect(workflow.status).toEqual("pending");
    expect(workflow.callbackLog).toContain("block only callback");
  });

  it("should support pure keyword style without positional args", async () => {
    const model: any = class {
      [key: string]: any;
      callbackLog: any = null;
      static {
        extend(this, MacroMethods);
        (this as any).stateMachine("status", { initial: "draft" }, (machine: any) => {
          machine.event("submit", (event: any) => event.transition({ draft: "pending" }));
          machine.beforeTransition({ from: "draft", to: "pending", do: "logPureKeyword" });
          machine.beforeTransition({ on: "submit", if: "shouldLog", do: "logEventKeyword" });
        });
      }
      constructor() {
        this.callbackLog = [];
        this.initializeStateMachines?.();
      }
      logPureKeyword() {
        return this.callbackLog.push("pure keyword callback");
      }
      logEventKeyword() {
        return this.callbackLog.push("event keyword callback");
      }
      shouldLog() {
        return true;
      }
    };
    const workflow: any = new model();
    await workflow.submit();
    expect(workflow.status).toEqual("pending");
    expect(workflow.callbackLog).toContain("pure keyword callback");
    expect(workflow.callbackLog).toContain("event keyword callback");
  });
});
