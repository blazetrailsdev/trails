import { ActionController } from "@blazetrails/actionpack";
import {
  classAttribute,
  Concern,
  extend,
  extractOptionsBang,
  TopLevel,
} from "@blazetrails/activesupport";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { hashDelete, rbBlockGivenP } from "@blazetrails/ruby-compat/hash";
import { rbObjClone } from "@blazetrails/ruby-compat/include";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Responder } from "./responder.js";

type MimeConfig = { only?: string[]; except?: string[] };
type Mimes = Readonly<Record<string, MimeConfig>>;
type Options = Record<string, unknown>;
type Collector = InstanceType<typeof ActionController.Collector>;
type Request = Parameters<Collector["negotiateFormat"]>[0] & { variant: readonly string[] | null };

interface RespondWithClassHost {
  responder: { call(...args: unknown[]): unknown };
  mimesForRespondTo: Mimes;
  clearRespondTo(): void;
}

interface RespondWithHost {
  constructor: unknown;
  request: Request;
  actionName: string;
  _processFormat(format: unknown): void;
  collectMimesFromClassLevel(): string[];
}

export function respondTo(this: RespondWithClassHost, ...mimes: (string | Options)[]): void {
  const options = extractOptionsBang(mimes) as Options;

  const onlyActions = rbFArray(hashDelete(options, "only")).map(String);
  const exceptActions = rbFArray(hashDelete(options, "except")).map(String);

  const hash: Record<string, MimeConfig> = { ...this.mimesForRespondTo };
  for (let mime of mimes as string[]) {
    mime = String(mime);
    hash[mime] = {};
    if (onlyActions.length > 0) hash[mime].only = onlyActions;
    if (exceptActions.length > 0) hash[mime].except = exceptActions;
  }
  this.mimesForRespondTo = Object.freeze(hash);
}

export function clearRespondTo(this: RespondWithClassHost): void {
  this.mimesForRespondTo = Object.freeze({});
}

export const ClassMethods = { respondTo, clearRespondTo };

export async function respondWith(
  this: RespondWithHost,
  ...resources: unknown[]
): Promise<unknown> {
  const block = rbBlockGivenP(resources[resources.length - 1])
    ? (resources.pop() as (collector: Collector) => unknown)
    : null;
  const klass = this.constructor as RespondWithClassHost;
  if (Object.keys(klass.mimesForRespondTo).length === 0) {
    throw new RuntimeError(
      "In order to use respond_with, first you need to declare the " +
        "formats your controller responds to in the class level.",
    );
  }

  const mimes = this.collectMimesFromClassLevel();
  const collector = new ActionController.Collector(mimes, this.request.variant);
  if (block) rbProcCall(block, collector);

  const format = collector.negotiateFormat(this.request);
  if (format != null) {
    this._processFormat(format);
    let options = resources.length === 1 ? {} : (extractOptionsBang(resources) as Options);
    options = rbObjClone(options);
    options.defaultResponse = collector.response;
    const responder = hashDelete(options, "responder") as RespondWithClassHost["responder"] | null;
    return (
      responder != null && (responder as unknown) !== false ? responder : klass.responder
    ).call(this, resources, options);
  } else {
    throw new ActionController.UnknownFormat();
  }
}

/** @internal */
export function verifyRequestedFormatBang(this: RespondWithHost): void {
  const mimes = this.collectMimesFromClassLevel();
  const collector = new ActionController.Collector(mimes, this.request.variant);

  if (collector.negotiateFormat(this.request) == null) {
    throw new ActionController.UnknownFormat();
  }
}

/** @internal */
export function collectMimesFromClassLevel(this: RespondWithHost): string[] {
  const action = String(this.actionName);
  const klass = this.constructor as RespondWithClassHost;

  return Object.keys(klass.mimesForRespondTo).filter((mime) => {
    const config = klass.mimesForRespondTo[mime];

    if (config.except != null) {
      return !config.except.includes(action);
    } else if (config.only != null) {
      return config.only.includes(action);
    } else {
      return true;
    }
  });
}

export const RespondWith = {
  ClassMethods,
  respondWith,
  verifyRequestedFormatBang,
  verifyRequestFormatBang: verifyRequestedFormatBang,
  collectMimesFromClassLevel,
};
extend(RespondWith, Concern);
Concern.included.call(RespondWith, null, function (this: RespondWithClassHost) {
  classAttribute.call(this, "responder", "mimesForRespondTo");
  this.responder = Responder;
  this.clearRespondTo();
});

(TopLevel.ActionController as unknown as { RespondWith?: typeof RespondWith }).RespondWith =
  RespondWith;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => RespondWith, null, "ActionController::RespondWith"],
  [() => ClassMethods, null, "ActionController::RespondWith::ClassMethods"],
]);
