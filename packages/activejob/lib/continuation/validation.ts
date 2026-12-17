import { defineModule } from "@blazetrails/ruby-compat/include";
import { rbObjAsString, rbObjClass } from "@blazetrails/ruby-compat/object";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { ActiveJob } from "../namespaces.js";
import type { Step } from "./step.js";

export interface ValidationHost {
  encountered: string[];
  completed: string[];
  current: Step | null;
  isRunningStep(): boolean;
  isCompleted(name: string): boolean;
  validateStepSymbolBang(name: string): void;
  validateStepNotEncounteredBang(name: string): void;
  validateStepNotNestedBang(name: string): void;
  validateStepResumeExpectedBang(name: string): void;
  validateStepExpectedOrderBang(name: string): void;
  raiseStepErrorBang(message: string): never;
}

/** @internal */
function validateStepBang(this: ValidationHost, name: string): void {
  this.validateStepSymbolBang(name);
  this.validateStepNotEncounteredBang(name);
  this.validateStepNotNestedBang(name);
  this.validateStepResumeExpectedBang(name);
  this.validateStepExpectedOrderBang(name);
}

/** @internal */
function validateStepSymbolBang(this: ValidationHost, name: string): void {
  if (!isSymbol(name)) {
    this.raiseStepErrorBang(
      `Step '${rbObjAsString(name)}' must be a Symbol, found '${rbObjAsString(rbObjClass(name))}'`,
    );
  }
}

/** @internal */
function validateStepNotEncounteredBang(this: ValidationHost, name: string): void {
  if (this.encountered.includes(name)) {
    this.raiseStepErrorBang(`Step '${symbolToS(name)}' has already been encountered`);
  }
}

/** @internal */
function validateStepNotNestedBang(this: ValidationHost, name: string): void {
  if (this.isRunningStep()) {
    this.raiseStepErrorBang(
      `Step '${symbolToS(name)}' is nested inside step '${symbolToS(this.current!.name)}'`,
    );
  }
}

/** @internal */
function validateStepResumeExpectedBang(this: ValidationHost, name: string): void {
  if (this.current && this.current.name !== name && !this.isCompleted(name)) {
    this.raiseStepErrorBang(
      `Step '${symbolToS(name)}' found, expected to resume from '${symbolToS(this.current.name)}'`,
    );
  }
}

/** @internal */
function validateStepExpectedOrderBang(this: ValidationHost, name: string): void {
  if (
    this.completed.length > this.encountered.length &&
    this.completed[this.encountered.length] !== name
  ) {
    this.raiseStepErrorBang(
      `Step '${symbolToS(name)}' found, expected to see '${symbolToS(this.completed[this.encountered.length])}'`,
    );
  }
}

/** @internal */
function raiseStepErrorBang(this: ValidationHost, message: string): never {
  throw new ActiveJob.Continuation.InvalidStepError(message);
}

export const Validation = defineModule(
  {},
  {},
  {
    validateStepBang,
    validateStepSymbolBang,
    validateStepNotEncounteredBang,
    validateStepNotNestedBang,
    validateStepResumeExpectedBang,
    validateStepExpectedOrderBang,
    raiseStepErrorBang,
  },
);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Validation, null, "ActiveJob::Continuation::Validation"]]);
