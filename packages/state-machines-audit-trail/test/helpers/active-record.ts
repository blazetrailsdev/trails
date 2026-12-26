import { Base, Rollback } from "@blazetrails/activerecord";
import {
  camelize,
  classAttribute,
  demodulize,
  isPresent,
  tableize,
  underscore,
} from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { constSet, extend } from "@blazetrails/ruby-compat/include";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import {
  rbModAttrReader,
  rbModAttrWriter,
  rbModName,
  TopLevel,
} from "@blazetrails/ruby-compat/object";
import { MacroMethods } from "@blazetrails/state-machines";
import "@blazetrails/state-machines-activerecord";
import "@blazetrails/state-machines-audit-trail";

function attrAccessor(klass: any, ...names: string[]): void {
  rbModAttrReader(klass.prototype, ...names);
  rbModAttrWriter(klass.prototype, ...names);
}

export class ApplicationRecord extends Base {
  declare static stateMachine: any;
  declare static stateMachines: any;
  declare static starting: Promise<void>;
  [attribute: string]: any;

  static {
    extend(this, MacroMethods);
    this.abstractClass = true;
  }
}

export class ARModelStateTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModel", { className: "ARModel" });
  }
}
constSet(TopLevel, "ARModelStateTransition", ARModelStateTransition);

export class ARModelNoInitialStateTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModelNoInitial", { className: "ARModelNoInitial" });
  }
}
constSet(TopLevel, "ARModelNoInitialStateTransition", ARModelNoInitialStateTransition);

export class ARModelWithoutNamespaceColumnStateTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModelWithoutNamespaceColumn", { className: "ARModelWithoutNamespaceColumn" });
  }
}
constSet(
  TopLevel,
  "ARModelWithoutNamespaceColumnStateTransition",
  ARModelWithoutNamespaceColumnStateTransition,
);

export class ARModelConditionalAuditTrailStateTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModelConditionalAuditTrail", { className: "ARModelConditionalAuditTrail" });
  }
}
constSet(
  TopLevel,
  "ARModelConditionalAuditTrailStateTransition",
  ARModelConditionalAuditTrailStateTransition,
);

export class ARModelWithoutTransitionColumnsStateTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModelWithoutTransitionColumns", {
      className: "ARModelWithoutTransitionColumns",
    });
  }
}
constSet(
  TopLevel,
  "ARModelWithoutTransitionColumnsStateTransition",
  ARModelWithoutTransitionColumnsStateTransition,
);

export class ARModelWithOnlyToColumnStateTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModelWithOnlyToColumn", { className: "ARModelWithOnlyToColumn" });
  }
}
constSet(
  TopLevel,
  "ARModelWithOnlyToColumnStateTransition",
  ARModelWithOnlyToColumnStateTransition,
);

export class ARModelWithUnwritableContextStateTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModelWithUnwritableContext", { className: "ARModelWithUnwritableContext" });
  }
}
constSet(
  TopLevel,
  "ARModelWithUnwritableContextStateTransition",
  ARModelWithUnwritableContextStateTransition,
);

export class ARModelWithNamespaceFooStateTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModelWithNamespace", { className: "ARModelWithNamespace" });
  }
}
constSet(
  TopLevel,
  "ARModelWithNamespaceFooStateTransition",
  ARModelWithNamespaceFooStateTransition,
);

export class ARModelWithTransitionWritersStateTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModelWithTransitionWriters", { className: "ARModelWithTransitionWriters" });
  }

  set event(value: string) {
    this.event_name = value;
  }

  set from(value: string) {
    this.from_state = value;
  }

  set to(value: string) {
    this.to_state = value;
  }
}
constSet(
  TopLevel,
  "ARModelWithTransitionWritersStateTransition",
  ARModelWithTransitionWritersStateTransition,
);

export class ARModelWithContextStateTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModelWithContext", { className: "ARModelWithContext" });
  }
}
constSet(TopLevel, "ARModelWithContextStateTransition", ARModelWithContextStateTransition);

export class ARModelWithMultipleContextStateTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModelWithMultipleContext", { className: "ARModelWithMultipleContext" });
  }
}
constSet(
  TopLevel,
  "ARModelWithMultipleContextStateTransition",
  ARModelWithMultipleContextStateTransition,
);

export class ARModelWithContextBasedOnOtherFieldStateTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModelWithContextBasedOnOtherField", {
      className: "ARModelWithContextBasedOnOtherField",
    });
  }
}
constSet(
  TopLevel,
  "ARModelWithContextBasedOnOtherFieldStateTransition",
  ARModelWithContextBasedOnOtherFieldStateTransition,
);

export class ARModelWithMultipleStateMachinesFirstTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModelWithMultipleStateMachines", {
      className: "ARModelWithMultipleStateMachines",
    });
  }
}
constSet(
  TopLevel,
  "ARModelWithMultipleStateMachinesFirstTransition",
  ARModelWithMultipleStateMachinesFirstTransition,
);

export class ARModelWithMultipleStateMachinesSecondTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModelWithMultipleStateMachines", {
      className: "ARModelWithMultipleStateMachines",
    });
  }
}
constSet(
  TopLevel,
  "ARModelWithMultipleStateMachinesSecondTransition",
  ARModelWithMultipleStateMachinesSecondTransition,
);

export class ARModelWithMultipleStateMachinesThirdTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModelWithMultipleStateMachines", {
      className: "ARModelWithMultipleStateMachines",
    });
  }
}
constSet(
  TopLevel,
  "ARModelWithMultipleStateMachinesThirdTransition",
  ARModelWithMultipleStateMachinesThirdTransition,
);

export class ARModel extends ApplicationRecord {
  static {
    this.stateMachine("state", { initial: "waiting" }, (machine: any) => {
      machine.auditTrail();
      machine.event("start", (event: any) => {
        event.transition({ from: ["waiting", "stopped"], to: "started" });
      });
      machine.event("stop", (event: any) => {
        event.transition({ started: "stopped" });
      });
    });
  }
}
constSet(TopLevel, "ARModel", ARModel);

export class ARModelNoInitial extends ApplicationRecord {
  static {
    this.stateMachine("state", { initial: "waiting" }, (machine: any) => {
      machine.auditTrail({ initial: false });
      machine.event("start", (event: any) => {
        event.transition({ from: ["waiting", "stopped"], to: "started" });
      });
      machine.event("stop", (event: any) => {
        event.transition({ started: "stopped" });
      });
    });
  }
}
constSet(TopLevel, "ARModelNoInitial", ARModelNoInitial);

export class ARModelWithoutNamespaceColumn extends ApplicationRecord {
  static {
    this.stateMachine("state", { initial: "waiting" }, (machine: any) => {
      machine.auditTrail();
      machine.event("start", (event: any) => {
        event.transition({ from: ["waiting", "stopped"], to: "started" });
      });
      machine.event("stop", (event: any) => {
        event.transition({ started: "stopped" });
      });
    });
  }
}
constSet(TopLevel, "ARModelWithoutNamespaceColumn", ARModelWithoutNamespaceColumn);

export class ARModelWithoutTransitionColumns extends ApplicationRecord {
  static {
    this.stateMachine("state", { initial: "waiting" }, (machine: any) => {
      machine.auditTrail({ context: "context" });
      machine.event("start", (event: any) => {
        event.transition({ waiting: "started" });
      });
    });
  }

  context(transition: any): unknown {
    return transition.to;
  }
}
constSet(TopLevel, "ARModelWithoutTransitionColumns", ARModelWithoutTransitionColumns);

export class ARModelWithOnlyToColumn extends ApplicationRecord {
  static {
    this.stateMachine("state", { initial: "waiting" }, (machine: any) => {
      machine.auditTrail();
      machine.event("start", (event: any) => {
        event.transition({ waiting: "started" });
      });
    });
  }
}
constSet(TopLevel, "ARModelWithOnlyToColumn", ARModelWithOnlyToColumn);

export class ARModelWithUnwritableContext extends ApplicationRecord {
  static {
    this.stateMachine("state", { initial: "waiting" }, (machine: any) => {
      machine.auditTrail({ context: "to" });
    });
  }

  to(): string {
    return "explicit context";
  }
}
constSet(TopLevel, "ARModelWithUnwritableContext", ARModelWithUnwritableContext);

export class ARModelWithTransitionWriters extends ApplicationRecord {
  static {
    this.stateMachine("state", { initial: "waiting" }, (machine: any) => {
      machine.auditTrail();
      machine.event("start", (event: any) => {
        event.transition({ waiting: "started" });
      });
    });
  }
}
constSet(TopLevel, "ARModelWithTransitionWriters", ARModelWithTransitionWriters);

export class ARModelConditionalAuditTrail extends ApplicationRecord {
  static {
    this.stateMachine("state", { initial: "waiting" }, (machine: any) => {
      machine.auditTrail({ if: "isShouldLogTransition" });
      machine.event("start", (event: any) => {
        event.transition({ from: ["waiting", "stopped"], to: "started" });
      });
      machine.event("stop", (event: any) => {
        event.transition({ started: "stopped" });
      });
    });
  }

  isShouldLogTransition(): boolean {
    return this.state === "stopped";
  }
}
constSet(TopLevel, "ARModelConditionalAuditTrail", ARModelConditionalAuditTrail);

export class ARModelWithNamespace extends ApplicationRecord {
  static {
    this.stateMachine("foo_state", { initial: "waiting", namespace: "foo" }, (machine: any) => {
      machine.auditTrail();
      machine.event("start", (event: any) => {
        event.transition({ from: ["waiting", "stopped"], to: "started" });
      });
      machine.event("stop", (event: any) => {
        event.transition({ started: "stopped" });
      });
    });
  }
}
constSet(TopLevel, "ARModelWithNamespace", ARModelWithNamespace);

export class ARModelWithContext extends ApplicationRecord {
  static {
    this.stateMachine("state", { initial: "waiting" }, (machine: any) => {
      machine.auditTrail({ context: "context" });
      machine.event("start", (event: any) => {
        event.transition({ from: ["waiting", "stopped"], to: "started" });
      });
      machine.event("stop", (event: any) => {
        event.transition({ started: "stopped" });
      });
    });
  }

  context(): unknown {
    return "Some context";
  }
}
constSet(TopLevel, "ARModelWithContext", ARModelWithContext);

export class ARModelWithMultipleContext extends ApplicationRecord {
  static {
    this.stateMachine("state", { initial: "waiting" }, (machine: any) => {
      machine.auditTrail({ context: ["context", "secondContext", "contextWithArgs"] });
      machine.event("start", (event: any) => {
        event.transition({ from: ["waiting", "stopped"], to: "started" });
      });
      machine.event("stop", (event: any) => {
        event.transition({ started: "stopped" });
      });
    });
  }

  context(): unknown {
    return "Some context";
  }

  secondContext(): string {
    return "Extra context";
  }

  contextWithArgs(transition: any): unknown {
    let id: unknown = null;
    if (isPresent(transition.args)) {
      const last = transition.args.at(-1);
      id = last.id ?? null;
      delete last.id;
    }
    return id;
  }
}
constSet(TopLevel, "ARModelWithMultipleContext", ARModelWithMultipleContext);

export class ARModelWithContextBasedOnOtherField extends ApplicationRecord {
  static {
    this.stateMachine("state", { initial: "waiting" }, (machine: any) => {
      machine.auditTrail({ context: "context" });
      machine.event("start", (event: any) => {
        event.transition({ from: ["waiting", "stopped"], to: "started" });
      });
      machine.event("stop", (event: any) => {
        event.transition({ started: "stopped" });
      });
    });
  }

  context(): unknown {
    return this.other_field;
  }
}
constSet(TopLevel, "ARModelWithContextBasedOnOtherField", ARModelWithContextBasedOnOtherField);

export class ARModelWithValidatedContextStateTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModelWithValidatedContext", { className: "ARModelWithValidatedContext" });
    this.validates("context", { presence: true });
  }
}
constSet(
  TopLevel,
  "ARModelWithValidatedContextStateTransition",
  ARModelWithValidatedContextStateTransition,
);

export class ARModelWithValidatedContext extends ApplicationRecord {
  static {
    attrAccessor(this, "context");
    this.stateMachine("state", { initial: "waiting" }, (machine: any) => {
      machine.auditTrail({ initial: false, context: "context" });
      machine.event("start", (event: any) => {
        event.transition({ waiting: "started" });
      });
    });
  }
}
constSet(TopLevel, "ARModelWithValidatedContext", ARModelWithValidatedContext);

export class ARModelRaisingContextStateTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModelRaisingContext", { className: "ARModelRaisingContext" });
  }
}
constSet(TopLevel, "ARModelRaisingContextStateTransition", ARModelRaisingContextStateTransition);

export class ARModelRaisingContext extends ApplicationRecord {
  static {
    attrAccessor(this, "contextError");
    this.stateMachine("state", { initial: "waiting" }, (machine: any) => {
      machine.auditTrail({ context: "context" });
      machine.event("start", (event: any) => {
        event.transition({ waiting: "started" });
      });
    });
  }

  context(): string {
    if (this.contextError) throw new this.contextError();

    return "Some context";
  }
}
constSet(TopLevel, "ARModelRaisingContext", ARModelRaisingContext);

export class ARModelAbortingFirstCreateStateTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModelAbortingFirstCreate", { className: "ARModelAbortingFirstCreate" });
  }
}
constSet(
  TopLevel,
  "ARModelAbortingFirstCreateStateTransition",
  ARModelAbortingFirstCreateStateTransition,
);

export class ARModelAbortingFirstCreate extends ApplicationRecord {
  static {
    attrAccessor(this, "abortCreate");
    this.stateMachine("state", { initial: "waiting" }, (machine: any) => {
      machine.auditTrail({ context: "context" });
      machine.event("start", (event: any) => {
        event.transition({ waiting: "started" });
      });
    });
    this.beforeCreate((record: any) => {
      if (record.abortCreate) {
        record.abortCreate = false;
        kernelThrow(":abort");
      }
    });
  }

  context(): unknown {
    return this.other_field;
  }
}
constSet(TopLevel, "ARModelAbortingFirstCreate", ARModelAbortingFirstCreate);

export class ARModelWithValidatedInitialContextStateTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModelWithValidatedInitialContext", {
      className: "ARModelWithValidatedInitialContext",
    });
    this.validates("context", { presence: true });
  }
}
constSet(
  TopLevel,
  "ARModelWithValidatedInitialContextStateTransition",
  ARModelWithValidatedInitialContextStateTransition,
);

export class ARModelWithValidatedInitialContext extends ApplicationRecord {
  static {
    attrAccessor(this, "context");
    this.stateMachine("state", { initial: "waiting" }, (machine: any) => {
      machine.auditTrail({ context: "context" });
      machine.event("start", (event: any) => {
        event.transition({ waiting: "started" });
      });
    });
  }
}
constSet(TopLevel, "ARModelWithValidatedInitialContext", ARModelWithValidatedInitialContext);

export class ARModelConditionalRetryStateTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModelConditionalRetry", { className: "ARModelConditionalRetry" });
  }
}
constSet(
  TopLevel,
  "ARModelConditionalRetryStateTransition",
  ARModelConditionalRetryStateTransition,
);

export class ARModelConditionalRetry extends ApplicationRecord {
  static {
    attrAccessor(this, "abortCreate", "logTransitions");
    this.stateMachine("state", { initial: "waiting" }, (machine: any) => {
      machine.auditTrail({ if: "logTransitions" });
      machine.event("start", (event: any) => {
        event.transition({ waiting: "started" });
      });
    });
    this.beforeCreate((record: any) => {
      if (record.abortCreate) {
        record.abortCreate = false;
        kernelThrow(":abort");
      }
    });
  }
}
constSet(TopLevel, "ARModelConditionalRetry", ARModelConditionalRetry);

export class ARModelHaltingCallbacksStateTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModelHaltingCallbacks", { className: "ARModelHaltingCallbacks" });
  }
}
constSet(
  TopLevel,
  "ARModelHaltingCallbacksStateTransition",
  ARModelHaltingCallbacksStateTransition,
);

export class ARModelHaltingCallbacks extends ApplicationRecord {
  static {
    this.stateMachine("state", { initial: "waiting" }, (machine: any) => {
      machine.afterTransition({ on: "machine_after_halt" }, () => kernelThrow(":halt"));

      machine.auditTrail();

      machine.aroundTransition(
        { on: "around_halt" },
        async (_object: any, _transition: any, block: any) => {
          await block();
          kernelThrow(":halt");
        },
      );

      machine.aroundTransition(
        { on: "around_raise" },
        async (_object: any, _transition: any, block: any) => {
          await block();
          throw new ArgumentError("raised after the state change");
        },
      );

      machine.event("branch_after_halt", (event: any) => {
        event.transition({ waiting: "started" }, { after: () => kernelThrow(":halt") });
      });
      machine.event("machine_after_halt", (event: any) => {
        event.transition({ waiting: "started" });
      });
      machine.event("around_halt", (event: any) => {
        event.transition({ waiting: "started" });
      });
      machine.event("around_raise", (event: any) => {
        event.transition({ waiting: "started" });
      });
    });
  }
}
constSet(TopLevel, "ARModelHaltingCallbacks", ARModelHaltingCallbacks);

export class ARModelDeferredStateTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModelDeferred", { className: "ARModelDeferred" });
  }
}
constSet(TopLevel, "ARModelDeferredStateTransition", ARModelDeferredStateTransition);

export class ARModelDeferredPhaseTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModelDeferred", { className: "ARModelDeferred" });
  }
}
constSet(TopLevel, "ARModelDeferredPhaseTransition", ARModelDeferredPhaseTransition);

export class ARModelDeferred extends ApplicationRecord {
  static {
    this.stateMachine("state", { initial: "waiting" }, (machine: any) => {
      machine.auditTrail();

      machine.beforeTransition({ on: "start" }, (record: any) => {
        record.phaseEvent = "advance";
      });

      machine.event("start", (event: any) => {
        event.transition({ waiting: "started" });
      });
    });
    this.stateMachine("phase", { initial: "draft" }, (machine: any) => {
      machine.auditTrail();
      machine.event("advance", (event: any) => {
        event.transition({ draft: "final" });
      });
    });
  }
}
constSet(TopLevel, "ARModelDeferred", ARModelDeferred);

export class ARModelNestedSaveStateTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModelNestedSave", { className: "ARModelNestedSave" });
  }
}
constSet(TopLevel, "ARModelNestedSaveStateTransition", ARModelNestedSaveStateTransition);

export class ARModelNestedSave extends ApplicationRecord {
  static {
    this.stateMachine(
      "state",
      { initial: "waiting", action: null, useTransactions: false },
      (machine: any) => {
        machine.auditTrail();

        machine.beforeTransition({ on: "wait" }, async (record: any) => {
          await record.saveBang();
          kernelThrow(":halt");
        });

        machine.event("wait", (event: any) => {
          event.transition({ waiting: "waiting" });
        });
      },
    );
  }
}
constSet(TopLevel, "ARModelNestedSave", ARModelNestedSave);

export class ARModelNestedEventStateTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModelNestedEvent", { className: "ARModelNestedEvent" });
  }
}
constSet(TopLevel, "ARModelNestedEventStateTransition", ARModelNestedEventStateTransition);

export class ARModelNestedEvent extends ApplicationRecord {
  static {
    this.stateMachine("state", { initial: "waiting" }, (machine: any) => {
      machine.auditTrail();

      machine.beforeTransition({ on: "start" }, (record: any, _transition: any) =>
        record.waitBang(),
      );

      machine.event("start", (event: any) => {
        event.transition({ waiting: "started" });
      });
      machine.event("wait", (event: any) => {
        event.transition({ waiting: "waiting" });
      });
    });
  }
}
constSet(TopLevel, "ARModelNestedEvent", ARModelNestedEvent);

export class ARModelSharedAuditTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModelShared", { className: "ARModelShared" });
  }
}
constSet(TopLevel, "ARModelSharedAuditTransition", ARModelSharedAuditTransition);

export class ARModelShared extends ApplicationRecord {
  static {
    this.stateMachine("state", { initial: "waiting" }, (machine: any) => {
      machine.auditTrail({ class: ARModelSharedAuditTransition, initial: false });
      machine.event("start", (event: any) => {
        event.transition({ waiting: "started" });
      });
    });
    this.stateMachine("phase", { initial: "draft", action: null }, (machine: any) => {
      machine.auditTrail({ class: ARModelSharedAuditTransition, initial: false });
      machine.event("advance", (event: any) => {
        event.transition({ draft: "final" });
      });
    });
  }
}
constSet(TopLevel, "ARModelShared", ARModelShared);

export class ARModelWithRequiredContextStateTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModelWithRequiredContext", { className: "ARModelWithRequiredContext" });
  }
}
constSet(
  TopLevel,
  "ARModelWithRequiredContextStateTransition",
  ARModelWithRequiredContextStateTransition,
);

export class ARModelWithRequiredContext extends ApplicationRecord {
  static {
    attrAccessor(this, "context");
    this.stateMachine("state", { initial: "waiting" }, (machine: any) => {
      machine.auditTrail({ initial: false, context: "context" });
      machine.event("start", (event: any) => {
        event.transition({ waiting: "started" });
      });
    });
  }
}
constSet(TopLevel, "ARModelWithRequiredContext", ARModelWithRequiredContext);

export class ARLateParentStateTransition extends ApplicationRecord {
  static {
    this.belongsTo("arLateParent", { className: "ARLateParent" });
  }
}
constSet(TopLevel, "ARLateParentStateTransition", ARLateParentStateTransition);

export class ARLateParent extends ApplicationRecord {}
constSet(TopLevel, "ARLateParent", ARLateParent);

export class ARLateChild extends ARLateParent {
  static {
    this.stateMachine("state", { initial: "waiting" }, (machine: any) => {
      machine.auditTrail();
      machine.event("start", (event: any) => {
        event.transition({ waiting: "started" });
      });
    });
  }
}
constSet(TopLevel, "ARLateChild", ARLateChild);

ARLateParent.stateMachine("state", { initial: "waiting" }, (machine: any) => {
  machine.auditTrail();
  machine.event("start", (event: any) => {
    event.transition({ waiting: "started" });
  });
});

async function startIfPossible(record: any): Promise<void> {
  if (await record.canStart()) await record.start(false);
}

export class ARModelDupInitStateTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModelDupInit", { className: "ARModelDupInit" });
  }
}
constSet(TopLevel, "ARModelDupInitStateTransition", ARModelDupInitStateTransition);

export class ARModelDupInit extends ApplicationRecord {
  declare static startOnInitialize: boolean;

  static {
    classAttribute.call(this, "startOnInitialize", { default: false });
    this.stateMachine("state", { initial: "waiting" }, (machine: any) => {
      machine.auditTrail();
      machine.event("start", (event: any) => {
        event.transition({ waiting: "started" });
      });
    });

    this.afterInitialize((record: any) => {
      if (record.constructor.startOnInitialize) this.starting = startIfPossible(record);
    });
  }
}
constSet(TopLevel, "ARModelDupInit", ARModelDupInit);

export class ARModelRaisingBeforeStateTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModelRaisingBefore", { className: "ARModelRaisingBefore" });
  }
}
constSet(TopLevel, "ARModelRaisingBeforeStateTransition", ARModelRaisingBeforeStateTransition);

export class ARModelRaisingBefore extends ApplicationRecord {
  static {
    this.stateMachine("state", { initial: "waiting" }, (machine: any) => {
      machine.auditTrail();

      machine.beforeTransition({ on: "explode" }, () => {
        throw new ArgumentError("refused by raising");
      });
      machine.beforeTransition({ on: "start" }, async (record: any, _transition: any) => {
        try {
          await record.explode();
        } catch (error) {
          if (!(error instanceof ArgumentError)) throw error;
        }
      });

      machine.event("start", (event: any) => {
        event.transition({ waiting: "started" });
      });
      machine.event("explode", (event: any) => {
        event.transition({ waiting: "exploded" });
      });
    });
  }
}
constSet(TopLevel, "ARModelRaisingBefore", ARModelRaisingBefore);

export class ARModelStartOnFindStateTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModelStartOnFind", { className: "ARModelStartOnFind" });
  }
}
constSet(TopLevel, "ARModelStartOnFindStateTransition", ARModelStartOnFindStateTransition);

export class ARModelStartOnFind extends ApplicationRecord {
  declare static startOnFind: boolean;

  static {
    classAttribute.call(this, "startOnFind", { default: false });
    this.stateMachine("state", { initial: "waiting" }, (machine: any) => {
      machine.auditTrail();
      machine.event("start", (event: any) => {
        event.transition({ waiting: "started" });
      });
    });

    this.afterFind((record: any) => {
      if (record.constructor.startOnFind) this.starting = startIfPossible(record);
    });
  }
}
constSet(TopLevel, "ARModelStartOnFind", ARModelStartOnFind);

export class ARModelLockingStateTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModelLocking", { className: "ARModelLocking" });
  }
}
constSet(TopLevel, "ARModelLockingStateTransition", ARModelLockingStateTransition);

export class ARModelLocking extends ApplicationRecord {
  static {
    this.stateMachine("state", { initial: "waiting" }, (machine: any) => {
      machine.auditTrail();

      machine.aroundTransition(
        { on: "start_with_lock" },
        (record: any, _transition: any, block: any) => record.withLock(() => block()),
      );
      machine.aroundTransition(
        { on: "start_lock_around" },
        async (record: any, _transition: any, block: any) => {
          await record.lockBang();
          await block();
        },
      );
      machine.beforeTransition({ on: "start_lock_before" }, (record: any, _transition: any) =>
        record.lockBang(),
      );
      machine.beforeTransition({ on: "start_with_lock_before" }, (record: any, _transition: any) =>
        record.withLock(() => null),
      );

      for (const name of [
        "start_with_lock",
        "start_lock_around",
        "start_lock_before",
        "start_with_lock_before",
      ]) {
        machine.event(name, (event: any) => event.transition({ waiting: "started" }));
      }
    });
  }
}
constSet(TopLevel, "ARModelLocking", ARModelLocking);

export class ARModelLateStartStateTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModelLateStart", { className: "ARModelLateStart" });
  }
}
constSet(TopLevel, "ARModelLateStartStateTransition", ARModelLateStartStateTransition);

export class ARModelLateStart extends ApplicationRecord {
  declare static startAfterSave: boolean;

  static {
    classAttribute.call(this, "startAfterSave", { default: false });

    this.afterSave(async (record: any) => {
      if (record.constructor.startAfterSave) await startIfPossible(record);
    });

    this.stateMachine("state", { initial: "waiting" }, (machine: any) => {
      machine.auditTrail();
      machine.event("start", (event: any) => {
        event.transition({ waiting: "started" });
      });
    });

    attrAccessor(this, "startAfterCreate");

    this.afterCreate(async (record: any) => {
      if (record.startAfterCreate) await record.start(false);
    });
  }
}
constSet(TopLevel, "ARModelLateStart", ARModelLateStart);

export class ARModelReloadAfterSaveStateTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModelReloadAfterSave", { className: "ARModelReloadAfterSave" });
  }
}
constSet(TopLevel, "ARModelReloadAfterSaveStateTransition", ARModelReloadAfterSaveStateTransition);

export class ARModelReloadAfterSave extends ApplicationRecord {
  static {
    this.afterSave(":reload");

    this.stateMachine("state", { initial: "waiting" }, (machine: any) => {
      machine.auditTrail();
      machine.event("start", (event: any) => {
        event.transition({ waiting: "started" });
      });
    });
  }
}
constSet(TopLevel, "ARModelReloadAfterSave", ARModelReloadAfterSave);

export class ARModelReloadAfterCreateStateTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModelReloadAfterCreate", { className: "ARModelReloadAfterCreate" });
  }
}
constSet(
  TopLevel,
  "ARModelReloadAfterCreateStateTransition",
  ARModelReloadAfterCreateStateTransition,
);

export class ARModelReloadAfterCreate extends ApplicationRecord {
  static {
    this.afterCreate(":reload");

    this.stateMachine("state", { initial: "waiting" }, (machine: any) => {
      machine.auditTrail();
      machine.event("start", (event: any) => {
        event.transition({ waiting: "started" });
      });
    });
  }
}
constSet(TopLevel, "ARModelReloadAfterCreate", ARModelReloadAfterCreate);

export class ARModelNestedSavepointSaveStateTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModelNestedSavepointSave", { className: "ARModelNestedSavepointSave" });
  }
}
constSet(
  TopLevel,
  "ARModelNestedSavepointSaveStateTransition",
  ARModelNestedSavepointSaveStateTransition,
);

export class ARModelNestedSavepointSave extends ApplicationRecord {
  static {
    attrAccessor(this, "nestOnce");

    this.afterSave(async (record: any) => {
      if (record.nestOnce) {
        record.nestOnce = false;
        await record.constructor.transaction(
          async () => {
            await record.saveBang();
            throw new Rollback();
          },
          { requiresNew: true },
        );
      }
    });

    this.stateMachine("state", { initial: "waiting" }, (machine: any) => {
      machine.auditTrail();
      machine.event("start", (event: any) => {
        event.transition({ waiting: "started" });
      });
    });
  }
}
constSet(TopLevel, "ARModelNestedSavepointSave", ARModelNestedSavepointSave);

export class ARModelReloadAfterAuditStateTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModelReloadAfterAudit", { className: "ARModelReloadAfterAudit" });
  }
}
constSet(
  TopLevel,
  "ARModelReloadAfterAuditStateTransition",
  ARModelReloadAfterAuditStateTransition,
);

export class ARModelReloadAfterAudit extends ApplicationRecord {
  static {
    this.stateMachine("state", { initial: "waiting" }, (machine: any) => {
      machine.auditTrail();
      machine.event("start", (event: any) => {
        event.transition({ waiting: "started" });
      });
      machine.event("stop", (event: any) => {
        event.transition({ started: "stopped" });
      });
    });

    this.afterSave(":reload");
  }
}
constSet(TopLevel, "ARModelReloadAfterAudit", ARModelReloadAfterAudit);

export class ARModelNestedThenReloadStateTransition extends ApplicationRecord {
  static {
    this.belongsTo("arModelNestedThenReload", { className: "ARModelNestedThenReload" });
  }
}
constSet(
  TopLevel,
  "ARModelNestedThenReloadStateTransition",
  ARModelNestedThenReloadStateTransition,
);

export class ARModelNestedThenReload extends ApplicationRecord {
  static {
    attrAccessor(this, "nestOnce");

    this.afterSave(async (record: any) => {
      if (record.nestOnce) {
        record.nestOnce = false;
        await record.constructor.transaction(
          async () => {
            await record.saveBang();
            throw new Rollback();
          },
          { requiresNew: true },
        );
        await record.reload();
      }
    });

    this.stateMachine("state", { initial: "waiting" }, (machine: any) => {
      machine.auditTrail();
      machine.event("start", (event: any) => {
        event.transition({ waiting: "started" });
      });
    });
  }
}
constSet(TopLevel, "ARModelNestedThenReload", ARModelNestedThenReload);

export class ARModelDescendant extends ARModel {}
constSet(TopLevel, "ARModelDescendant", ARModelDescendant);

export class ARModelDescendantWithOwnStateMachinesStateTransition extends ApplicationRecord {}
constSet(
  TopLevel,
  "ARModelDescendantWithOwnStateMachinesStateTransition",
  ARModelDescendantWithOwnStateMachinesStateTransition,
);

export class ARModelDescendantWithOwnStateMachines extends ARModel {
  static {
    this.stateMachine("state", { initial: "new" }, (machine: any) => {
      machine.auditTrail();
      machine.event("complete", (event: any) => {
        event.transition({ from: ["new"], to: "completed" });
      });
    });
  }
}
constSet(TopLevel, "ARModelDescendantWithOwnStateMachines", ARModelDescendantWithOwnStateMachines);

export class ARModelWithMultipleStateMachines extends ApplicationRecord {
  static {
    this.stateMachine("first", { initial: "beginning" }, (machine: any) => {
      machine.auditTrail();
      machine.event("begin_first", (event: any) => {
        event.transition({ from: "beginning", to: "end" });
      });
    });
    this.stateMachine("second", (machine: any) => {
      machine.auditTrail();
      machine.event("begin_second", (event: any) => {
        event.transition({ from: null, to: "beginning_second" });
      });
    });
    this.stateMachine("third", { action: null }, (machine: any) => {
      machine.auditTrail();
      machine.event("begin_third", (event: any) => {
        event.transition({ from: null, to: "beginning_third" });
      });
      machine.event("end_third", (event: any) => {
        event.transition({ from: "beginning_third", to: "done_third" });
      });
    });
  }
}
constSet(TopLevel, "ARModelWithMultipleStateMachines", ARModelWithMultipleStateMachines);

export class ARResourceStateTransition extends ApplicationRecord {
  static {
    this.belongsTo("arResource", { polymorphic: true });
  }
}
constSet(TopLevel, "ARResourceStateTransition", ARResourceStateTransition);

export class ARFirstModelWithPolymorphicStateTransition extends ApplicationRecord {
  static {
    this.stateMachine("state", { initial: "pending" }, (machine: any) => {
      machine.auditTrail({ class: ARResourceStateTransition, as: "arResource" });
      machine.event("start", (event: any) => {
        event.transition({ from: "pending", to: "in_progress" });
      });
      machine.event("finish", (event: any) => {
        event.transition({ from: "in_progress", to: "complete" });
      });
    });
  }
}
constSet(
  TopLevel,
  "ARFirstModelWithPolymorphicStateTransition",
  ARFirstModelWithPolymorphicStateTransition,
);

export class ARSecondModelWithPolymorphicStateTransition extends ApplicationRecord {
  static {
    this.stateMachine("state", { initial: "pending" }, (machine: any) => {
      machine.auditTrail({ class: ARResourceStateTransition, as: "arResource" });
      machine.event("start", (event: any) => {
        event.transition({ from: "pending", to: "in_progress" });
      });
      machine.event("finish", (event: any) => {
        event.transition({ from: "in_progress", to: "complete" });
      });
    });
  }
}
constSet(
  TopLevel,
  "ARSecondModelWithPolymorphicStateTransition",
  ARSecondModelWithPolymorphicStateTransition,
);

export const SomeModule: any = {};
constSet(TopLevel, "SomeModule", SomeModule);

constSet(
  SomeModule,
  "ARModelStateTransition",
  class ARModelStateTransition extends ApplicationRecord {
    static {
      this.belongsTo("arModel", { className: "SomeModule::ARModel" });
    }
  },
);

constSet(SomeModule, "ARModel", class ARModel extends ApplicationRecord {});
SomeModule.ARModel.stateMachine("state", { initial: "waiting" }, (machine: any) => {
  machine.auditTrail();
  machine.event("start", (event: any) => {
    event.transition({ from: ["waiting", "stopped"], to: "started" });
  });
  machine.event("stop", (event: any) => {
    event.transition({ started: "stopped" });
  });
});

let created = false;

export const AuditTrailTestSchema = {
  createModelTable(
    ownerClass: any,
    multipleStateMachines = false,
    stateColumn: string | null = null,
    additionalField: string | null = null,
  ): Promise<void> {
    return createTable(tableize(rbModName(ownerClass)!), async (t) => {
      if (isPresent(stateColumn)) await t.string(stateColumn);
      else if (!multipleStateMachines) await t.string("state");
      await t.string("type");

      if (multipleStateMachines) {
        await t.string("first");
        await t.string("second");
        await t.string("third");
      }

      if (additionalField) await t.string(additionalField);

      await t.timestamps({ null: false });
    });
  },

  createTransitionTable(
    ownerClassName: string,
    state: string,
    { addContext = false, polymorphic = false, addNamespace = true } = {},
  ): Promise<void> {
    const className = `${ownerClassName}${camelize(state)}Transition`;
    return createTable(tableize(className), async (t) => {
      await t.references(underscore(demodulize(ownerClassName)), { index: false, polymorphic });
      if (addNamespace) await t.string("namespace");
      await t.string("event");
      await t.string("from");
      await t.string("to");

      if (addContext) await t.string("context");
      if (addContext) await t.string("second_context");
      if (addContext) await t.string("context_with_args");
      await t.datetime("created_at");
    });
  },

  async createModelTables(): Promise<void> {
    for (const klass of [
      ARModel,
      ARModelNoInitial,
      ARModelWithContext,
      ARModelWithMultipleContext,
      ARModelWithValidatedContext,
      ARModelWithoutNamespaceColumn,
      ARModelConditionalAuditTrail,
      ARModelWithValidatedInitialContext,
      ARModelWithoutTransitionColumns,
      ARModelWithOnlyToColumn,
      ARModelWithTransitionWriters,
      ARModelWithUnwritableContext,
      ARModelConditionalRetry,
      ARModelHaltingCallbacks,
      ARModelNestedSave,
      ARModelNestedEvent,
      ARModelWithRequiredContext,
      ARLateParent,
      ARModelDupInit,
      ARModelRaisingBefore,
      ARModelStartOnFind,
      ARModelLocking,
      ARModelLateStart,
      ARModelReloadAfterSave,
      ARModelReloadAfterCreate,
      ARModelNestedSavepointSave,
      ARModelReloadAfterAudit,
      ARModelNestedThenReload,
      ARModelRaisingContext,
      ARFirstModelWithPolymorphicStateTransition,
      ARSecondModelWithPolymorphicStateTransition,
    ]) {
      await this.createModelTable(klass);
    }

    await this.createModelTable(ARModelWithNamespace, false, "foo_state");
    await this.createModelTable(ARModelWithMultipleStateMachines, true);
    await this.createModelTable(ARModelWithContextBasedOnOtherField, false, "state", "other_field");
    await this.createModelTable(ARModelAbortingFirstCreate, false, "state", "other_field");
    await this.createModelTable(ARModelDeferred, false, "state", "phase");
    await this.createModelTable(ARModelShared, false, "state", "phase");
  },

  createRequiredContextTransitionTable(): Promise<void> {
    return createTable("ar_model_with_required_context_state_transitions", async (t) => {
      await t.references("ar_model_with_required_context", { index: false });
      await t.string("namespace");
      await t.string("event");
      await t.string("from");
      await t.string("to");
      await t.string("context", { null: false });
      await t.datetime("created_at");
    });
  },

  async createPartialTransitionTables(): Promise<void> {
    for (const [ownerClassName, columns] of Object.entries({
      ARModelWithoutTransitionColumns: ["context"],
      ARModelWithOnlyToColumn: ["to"],
      ARModelWithUnwritableContext: ["event", "from"],
      ARModelWithTransitionWriters: ["event_name", "from_state", "to_state"],
    })) {
      await createTable(tableize(`${ownerClassName}StateTransition`), async (t) => {
        await t.references(underscore(ownerClassName), { index: false });
        await t.string(...columns);
      });
    }
  },

  async createBang(): Promise<void> {
    if (created) return;

    await this.createModelTables();
    for (const name of [
      "ARModel",
      "ARModelNoInitial",
      "ARModelConditionalAuditTrail",
      "ARModelConditionalRetry",
      "ARModelHaltingCallbacks",
      "ARModelDeferred",
      "ARModelNestedSave",
      "ARModelNestedEvent",
      "ARLateParent",
      "ARModelDupInit",
      "ARModelRaisingBefore",
      "ARModelStartOnFind",
      "ARModelLocking",
      "ARModelLateStart",
      "ARModelReloadAfterSave",
      "ARModelReloadAfterCreate",
      "ARModelNestedSavepointSave",
      "ARModelReloadAfterAudit",
      "ARModelNestedThenReload",
    ]) {
      await this.createTransitionTable(name, "state");
    }
    await this.createRequiredContextTransitionTable();
    await this.createPartialTransitionTables();
    await this.createTransitionTable("ARModelShared", "audit");
    await this.createTransitionTable("ARModelDeferred", "phase");

    await this.createTransitionTable("ARModelWithoutNamespaceColumn", "state", {
      addNamespace: false,
    });
    await this.createTransitionTable("ARModelWithNamespace", "foo_state", { addContext: false });
    for (const name of [
      "ARModelWithContext",
      "ARModelWithMultipleContext",
      "ARModelWithContextBasedOnOtherField",
      "ARModelWithValidatedContext",
      "ARModelWithValidatedInitialContext",
      "ARModelAbortingFirstCreate",
      "ARModelRaisingContext",
    ]) {
      await this.createTransitionTable(name, "state", { addContext: true });
    }
    await this.createTransitionTable("ARModelWithMultipleStateMachines", "first");
    await this.createTransitionTable("ARModelWithMultipleStateMachines", "second");
    await this.createTransitionTable("ARModelWithMultipleStateMachines", "third");
    await this.createTransitionTable("ARResource", "state", { polymorphic: true });
    await this.createTransitionTable("ARModelDescendantWithOwnStateMachines", "state");

    created = true;
  },

  async clear(): Promise<void> {
    await Base.withConnection(async (connection) => {
      for (const table of tables) {
        await connection.execute(`DELETE FROM ${connection.quoteTableName(table)}`);
      }
    });
  },

  async dropBang(): Promise<void> {
    await Base.withConnection(async (connection) => {
      for (const table of tables.splice(0)) await connection.dropTable(table, { ifExists: true });
    });
    created = false;
  },
};

const tables: string[] = [];

async function createTable(name: string, block: (t: any) => Promise<void>): Promise<void> {
  tables.push(name);
  await Base.withConnection((connection) => connection.createTable(name, { force: true }, block));
}
