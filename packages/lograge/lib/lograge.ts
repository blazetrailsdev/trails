import { ActionController } from "@blazetrails/actionpack";
import {
  Deprecation,
  LogSubscriber,
  Notifications,
  callerLocations,
  classify,
  constantize,
  mattrAccessor,
  underscore,
  type NotificationEvent as Event,
} from "@blazetrails/activesupport";
import {
  LogSubscriber as ActionViewLogSubscriber,
  Start,
} from "@blazetrails/actionview/log-subscriber";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { constDefined, publicInstanceMethods } from "@blazetrails/ruby-compat/include";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";
import {
  TopLevel,
  isPlainHash,
  rbObjAsString,
  rbObjRespondTo,
  rbProcCall,
  rtest,
} from "@blazetrails/ruby-compat/object";
import { Cee } from "./formatters/cee.js";
import { Graylog2 } from "./formatters/graylog2.js";
import { MethodAndPath } from "./formatters/helpers/method-and-path.js";
import { SafeJson } from "./formatters/helpers/safe-json.js";
import { Json } from "./formatters/json.js";
import { KeyValueDeep } from "./formatters/key-value-deep.js";
import { KeyValue } from "./formatters/key-value.js";
import { L2met } from "./formatters/l2met.js";
import { Lines } from "./formatters/lines.js";
import { Logstash } from "./formatters/logstash.js";
import { LTSV } from "./formatters/ltsv.js";
import { Raw } from "./formatters/raw.js";
import { ActionCable as ActionCableLogSubscriber } from "./log-subscribers/action-cable.js";
import { ActionController as ActionControllerLogSubscriber } from "./log-subscribers/action-controller.js";
import { Base } from "./log-subscribers/base.js";
import {
  Lograge as LogrageModule,
  type BeforeFormat,
  type CustomOptions,
  type LogrageApplication,
  type LogrageNamespace,
} from "./namespaces.js";
import { OrderedOptions } from "./ordered-options.js";
import { SilentLogger } from "./silent-logger.js";
import { VERSION } from "./version.js";

type Data = Record<string, unknown>;

type IgnoreTest = (event: Event) => unknown;

type Listener = ReturnType<typeof Notifications.notifier.allListenersFor>[number];

type AppendInfoToPayload = (this: object, payload: Data) => void | Promise<void>;

type ControllerClass = { prototype: { appendInfoToPayload: AppendInfoToPayload } };

const Formatters = {
  name: "Lograge::Formatters",
  Cee,
  Graylog2,
  Helpers: { name: "Lograge::Formatters::Helpers", MethodAndPath, SafeJson },
  Json,
  KeyValue,
  KeyValueDeep,
  L2met,
  Lines,
  Logstash,
  LTSV,
  Raw,
};

const LogSubscribers = {
  name: "Lograge::LogSubscribers",
  ActionCable: ActionCableLogSubscriber,
  ActionController: ActionControllerLogSubscriber,
  Base,
};

const classVariables: {
  customOptions: CustomOptions;
  beforeFormat: BeforeFormat;
  ignoreTests: IgnoreTest[] | null;
} = { customOptions: null, beforeFormat: null, ignoreTests: null };

let _ignoreTests: IgnoreTest[] | undefined;

let _deprecator: Deprecation | undefined;

export function setCustomOptions(options: CustomOptions): void {
  classVariables.customOptions = options;
}

export function customOptions(event: Event): Data | null | undefined {
  if (rbObjRespondTo(classVariables.customOptions, "call")) {
    return rbProcCall(classVariables.customOptions, event) as Data | null | undefined;
  } else {
    return classVariables.customOptions as Data | null;
  }
}

export function setBeforeFormat(block: BeforeFormat): void {
  classVariables.beforeFormat = block;
}

export function beforeFormat(data: Data, payload: Data): Data {
  let result: Data | null | undefined | void = null;
  if (rtest(classVariables.beforeFormat))
    result = rbProcCall(classVariables.beforeFormat, data, payload) as Data | null;
  return rtest(result) ? result : data;
}

export function ignoreActions(actions: string | string[] | null | undefined): void {
  Lograge.ignore((event) => {
    const params = event.payload;
    return rbFArray(actions).includes(
      `${rbObjAsString(Lograge.controllerField(params))}#${rbObjAsString(params.action)}`,
    );
  });
}

export function controllerField(params: Data): unknown {
  return params.controller ?? params.channelClass ?? params.connectionClass;
}

export function ignoreTests(): IgnoreTest[] {
  return (_ignoreTests ??= []);
}

export function setIgnoreTests(tests: IgnoreTest[]): void {
  classVariables.ignoreTests = tests;
}

export function ignore(test: IgnoreTest | null | undefined): void {
  if (test) Lograge.ignoreTests().push(test);
}

export function ignoreNothing(): void {
  _ignoreTests = [];
}

export function isIgnore(event: Event): boolean {
  return Lograge.ignoreTests().some((ignoreTest) => rtest(rbProcCall(ignoreTest, event)));
}

export function removeExistingLogSubscriptions(): void {
  for (const subscriber of LogSubscriber.logSubscribers()) {
    if (subscriber instanceof ActionViewLogSubscriber) {
      Lograge.unsubscribe("action_view", subscriber);
    } else if (subscriber instanceof ActionController.LogSubscriber) {
      Lograge.unsubscribe("action_controller", subscriber);
    }
  }

  removeEventReporterLogSubscriptions();
}

type EventReporter = NonNullable<typeof TopLevel.ActiveSupport>["eventReporter"];
type EventSubscriberClass = Extract<
  Parameters<EventReporter["unsubscribe"]>[0],
  abstract new (...args: never[]) => object
>;

/** @internal */
function removeEventReporterLogSubscriptions(): void {
  for (const klass of trailsEventReporterLogSubscriberClasses()) {
    TopLevel.ActiveSupport!.eventReporter.unsubscribe(klass);
  }
}

/** @internal */
function trailsEventReporterLogSubscriberClasses(): EventSubscriberClass[] {
  if (!constDefined(TopLevel.ActiveSupport!, "EventReporter::LogSubscriber")) return [];

  const superclass = constantize("ActiveSupport::EventReporter::LogSubscriber") as {
    prototype: object;
  };
  return [ActionController.LogSubscriber, ActionViewLogSubscriber].filter(
    (klass): klass is typeof klass & EventSubscriberClass =>
      Object.prototype.isPrototypeOf.call(superclass.prototype, klass.prototype),
  );
}

export function unsubscribe(component: string, subscriber: object): void {
  const events = publicInstanceMethods(subscriber.constructor, false).filter(
    (method) => method !== "call",
  );
  for (let event of events) {
    event = underscore(event);
    if (event.startsWith("is_")) event = `${event.slice(3)}?`;
    for (const listener of Lograge.notificationListenersFor(`${event}.${component}`)) {
      if (Lograge.isTrailsLogSubscriber(listener, subscriber)) Notifications.unsubscribe(listener);
    }
  }
}

export function isTrailsLogSubscriber(listener: Listener, subscriber: object): boolean {
  const delegate = (listener as { delegate?: unknown }).delegate;
  if (delegate === subscriber) return true;

  return delegate instanceof Start;
}

export async function setup(app: LogrageApplication): Promise<void> {
  Lograge.application = app;
  Lograge.disableRackCacheVerboseOutput();
  await Lograge.keepOriginalTrailsLog();

  Lograge.attachToActionController();
  if (TopLevel.ActionCable !== undefined) await Lograge.attachToActionCable();

  Lograge.setLogrageLogOptions();
  Lograge.setupCustomPayload();
  Lograge.supportDeprecatedConfig();
  Lograge.setFormatter();
  Lograge.setIgnores();
}

export function setIgnores(): void {
  Lograge.ignoreActions(Lograge.logrageConfig().ignoreActions);
  Lograge.ignore(Lograge.logrageConfig().ignoreCustom);
}

export function setFormatter(): void {
  const { formatter } = Lograge.logrageConfig();
  Lograge.formatter = rtest(formatter) ? formatter : new Lograge.Formatters.KeyValue();
}

export function attachToActionController(): void {
  Lograge.LogSubscribers.ActionController.attachTo("action_controller");
}

export async function attachToActionCable(): Promise<void> {
  await import("./trails-ext/action-cable/channel/base.js");
  await import("./trails-ext/action-cable/connection/base.js");

  Lograge.LogSubscribers.ActionCable.attachTo("action_cable");
}

export function setupCustomPayload(): void {
  if (!rbObjRespondTo(Lograge.logrageConfig().customPayloadMethod, "call")) return;

  const baseClasses = rbFArray(Lograge.logrageConfig().baseControllerClass).map((klass) =>
    typeof klass === "string" ? constantize(klass) : null,
  ) as ControllerClass[];
  if (baseClasses.length === 0)
    baseClasses.push((TopLevel.ActionController as unknown as { Base: ControllerClass }).Base);

  for (const baseClass of baseClasses) {
    Lograge.extendBaseClass(baseClass);
  }
}

export function extendBaseClass(klass: ControllerClass): void {
  const appendPayloadMethod = klass.prototype.appendInfoToPayload;
  const customPayloadMethod = Lograge.logrageConfig().customPayloadMethod!;

  rbModDefineMethod(
    klass,
    "appendInfoToPayload",
    function (this: object, payload: Data): void | Promise<void> {
      const setCustomPayload = (): void | Promise<void> => {
        const customPayload = rbProcCall(customPayloadMethod, this);
        if (typeof (customPayload as PromiseLike<unknown> | null)?.then === "function") {
          return Promise.resolve(customPayload).then((value) => {
            payload.customPayload = value;
          });
        }
        payload.customPayload = customPayload;
      };

      const appended = appendPayloadMethod.call(this, payload);
      return typeof (appended as PromiseLike<void> | undefined)?.then === "function"
        ? Promise.resolve(appended).then(setCustomPayload)
        : setCustomPayload();
    },
  );
}

export function setLogrageLogOptions(): void {
  Lograge.logger = Lograge.logrageConfig().logger ?? null;
  Lograge.setCustomOptions(Lograge.logrageConfig().customOptions ?? null);
  Lograge.setBeforeFormat(Lograge.logrageConfig().beforeFormat ?? null);
  const { logLevel } = Lograge.logrageConfig();
  Lograge.logLevel = rtest(logLevel) ? logLevel : "info";
}

export function disableRackCacheVerboseOutput(): void {
  if (isRackCacheHashlike(Lograge.application)) {
    (Lograge.application.config.actionDispatch as { rackCache: Data }).rackCache.verbose = false;
  }
}

export async function keepOriginalTrailsLog(): Promise<void> {
  if (Lograge.logrageConfig().keepOriginalTrailsLog) return;

  await import("./trails-ext/rack/logger.js");

  if (TopLevel.ActionCable !== undefined) {
    await import("./trails-ext/action-cable/server/base.js");
  }

  Lograge.removeExistingLogSubscriptions();
}

/** @internal */
function isRackCacheHashlike(app: LogrageApplication): boolean {
  return isPlainHash((app.config.actionDispatch as { rackCache?: unknown }).rackCache);
}

export function supportDeprecatedConfig(): void {
  if (!rtest(Lograge.logrageConfig().logFormat)) return;

  let legacyLogFormat = Lograge.logrageConfig().logFormat!;
  const warning = "config.lograge.logFormat is deprecated. Use config.lograge.formatter instead.";
  const caller = callerLocations();
  Lograge.deprecator().warn(warning, caller);
  if (legacyLogFormat === "lograge") legacyLogFormat = "key_value";
  Lograge.logrageConfig().formatter = new (
    constantize(`Lograge::Formatters::${classify(legacyLogFormat)}`) as new () => KeyValue
  )();
}

export function logrageConfig(): OrderedOptions {
  return Lograge.application.config.lograge as OrderedOptions;
}

export function deprecator(): Deprecation {
  return (_deprecator ??= new Deprecation("1.0", "Lograge"));
}

export function notificationListenersFor(name: string): Listener[] {
  return Notifications.notifier.allListenersFor(name);
}

const functions = {
  VERSION,
  Formatters,
  LogSubscribers,
  OrderedOptions,
  SilentLogger,
  setCustomOptions,
  customOptions,
  setBeforeFormat,
  beforeFormat,
  ignoreActions,
  controllerField,
  ignoreTests,
  setIgnoreTests,
  ignore,
  ignoreNothing,
  isIgnore,
  removeExistingLogSubscriptions,
  unsubscribe,
  isTrailsLogSubscriber,
  setup,
  setIgnores,
  setFormatter,
  attachToActionController,
  attachToActionCable,
  setupCustomPayload,
  extendBaseClass,
  setLogrageLogOptions,
  disableRackCacheVerboseOutput,
  keepOriginalTrailsLog,
  supportDeprecatedConfig,
  logrageConfig,
  deprecator,
  notificationListenersFor,
};

export const Lograge: LogrageNamespace & typeof functions = Object.assign(LogrageModule, functions);

mattrAccessor.call(Lograge, "logger", "application");

mattrAccessor.call(Lograge, "logLevel");
Lograge.logLevel = "info";

mattrAccessor.call(Lograge, "formatter");
