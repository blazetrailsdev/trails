import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { Machine } from "@blazetrails/state-machines/machine";
import { Transition } from "@blazetrails/state-machines/transition";

export function actionHook() {
  const superclass: any = class {
    [key: string]: any;
    constructor() {
      this.initializeStateMachines?.();
    }
    save() {
      return true;
    }
  };

  const klass: any = class Klass extends superclass {
    saved: any = null;
    stateOnSave: any = null;
    stateEventOnSave: any = null;
    stateEventTransitionOnSave: any = null;

    save() {
      this.saved = true;
      this.stateOnSave = this.state;
      this.stateEventOnSave = this.stateEvent;
      this.stateEventTransitionOnSave = this.stateEventTransition;
      return rbCallSuper(this, Klass.prototype.save);
    }
  };

  const machine: any = new Machine(klass, { initial: "parked", action: "save" });
  machine.state("idling");
  machine.event("ignite");

  const object = new klass();

  const transition = new Transition(object, machine, "ignite", "parked", "idling");
  return { klass, superclass, machine, object, transition };
}
