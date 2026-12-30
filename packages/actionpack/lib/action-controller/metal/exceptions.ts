import { Correctable, SpellChecker } from "@blazetrails/did-you-mean";
import { toSentence } from "@blazetrails/activesupport";
import { excBacktrace, excSetBacktrace } from "@blazetrails/ruby-compat/backtrace-location";
import { include } from "@blazetrails/ruby-compat/include";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";

import type { RouteSetLike } from "../../abstract-controller/url-for.js";

export class ActionControllerError extends StandardError {}

export class BadRequest extends ActionControllerError {
  constructor(msg?: string, errinfo?: Error | null) {
    super(msg);
    if (errinfo) excSetBacktrace(this, excBacktrace(errinfo));
  }
}

export class RenderError extends ActionControllerError {}

export class RoutingError extends ActionControllerError {
  readonly failures: [route: unknown, reason: string][];

  constructor(message: string, failures: [route: unknown, reason: string][] = []) {
    super(message);
    this.failures = failures;
  }
}

export class UrlGenerationError extends ActionControllerError {
  readonly routes: unknown;
  readonly routeName: string | null;
  readonly methodName: string | null;
  #cachedCorrections: string[] | null = null;

  constructor(
    message: string,
    routes: unknown = null,
    routeName: string | null = null,
    methodName: string | null = null,
  ) {
    super(message);
    this.routes = routes;
    this.routeName = routeName;
    this.methodName = methodName;
  }

  get corrections(): string[] {
    if (this.#cachedCorrections !== null) return this.#cachedCorrections;
    if (!this.routeName || !this.routes) {
      this.#cachedCorrections = [];
      return this.#cachedCorrections;
    }
    const routes = this.routes as Partial<RouteSetLike> | undefined;
    const helpers = routes?.namedRoutes?.helperNames() ?? [];
    const pattern = new RegExp(this.routeName);
    const maybeThese = helpers.filter((name) => pattern.test(name) && name !== this.methodName);
    this.#cachedCorrections = new SpellChecker({ dictionary: maybeThese }).correct(this.routeName);
    return this.#cachedCorrections;
  }
}
include(UrlGenerationError, Correctable);

export class MethodNotAllowed extends ActionControllerError {
  constructor(...allowedMethods: string[]) {
    super(`Only ${toSentence(allowedMethods)} requests are allowed.`);
  }
}

export class NotImplemented extends MethodNotAllowed {}

export class MissingFile extends ActionControllerError {}

export class SessionOverflowError extends ActionControllerError {
  static DEFAULT_MESSAGE =
    "Your session data is larger than the data column in which it is to be stored. You must increase the size of your data column if you intend to store large data.";

  constructor(message?: string) {
    super(message ?? SessionOverflowError.DEFAULT_MESSAGE);
  }
}

export class UnknownHttpMethod extends ActionControllerError {}

export class UnknownFormat extends ActionControllerError {
  constructor(message?: string) {
    super(message ?? "ActionController::UnknownFormat");
  }
}

export class RespondToMismatchError extends ActionControllerError {
  static DEFAULT_MESSAGE =
    "respond_to was called multiple times and matched with conflicting formats in this action. Please note that you may only call respond_to and match on a single format per action.";

  constructor(message?: string) {
    super(message ?? RespondToMismatchError.DEFAULT_MESSAGE);
  }
}

export class MissingExactTemplate extends UnknownFormat {
  readonly controller: (abstract new (...args: never) => unknown) & { controllerPath(): string };
  readonly actionName: string;

  constructor(
    message: string,
    controller: (abstract new (...args: never) => unknown) & { controllerPath(): string },
    actionName: string,
  ) {
    super(message);
    this.controller = controller;
    this.actionName = actionName;
  }
}

export class TooManyRequests extends ActionControllerError {}
