import { block, fetch } from "@blazetrails/ruby-compat/hash";
import { rbCClass, rbModToS, rbObjClass, rbObjClassname } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";

export class Error extends StandardError {}

export interface NotAuthorizedErrorOptions {
  message?: string;
  query?: string;
  record?: unknown;
  policy?: unknown;
}

export class NotAuthorizedError extends Error {
  readonly query: string | undefined;
  readonly record: unknown;
  readonly policy: unknown;

  constructor(options: string | NotAuthorizedErrorOptions = {}) {
    let message: string;
    let query: string | undefined;
    let record: unknown;
    let policy: unknown;
    if (typeof options === "string") {
      message = options;
    } else {
      query = options.query;
      record = options.record;
      policy = options.policy;

      message = fetch<string>(
        options as Record<string, unknown>,
        "message",
        block(() => {
          const recordName =
            rbObjClass(record) === rbCClass
              ? rbModToS(record as abstract new () => unknown)
              : `this ${rbObjClassname(record)}`;
          return `not allowed to ${rbObjClassname(policy)}#${query} ${recordName}`;
        }),
      );
    }

    super(message);
    this.query = query;
    this.record = record;
    this.policy = policy;
  }
}

export class InvalidConstructorError extends Error {}

export class AuthorizationNotPerformedError extends Error {}

export class PolicyScopingNotPerformedError extends AuthorizationNotPerformedError {}

export class NotDefinedError extends Error {}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => AuthorizationNotPerformedError, null, "Pundit::AuthorizationNotPerformedError"],
  [() => Error, null, "Pundit::Error"],
  [() => InvalidConstructorError, null, "Pundit::InvalidConstructorError"],
  [() => NotAuthorizedError, null, "Pundit::NotAuthorizedError"],
  [() => NotDefinedError, null, "Pundit::NotDefinedError"],
  [() => PolicyScopingNotPerformedError, null, "Pundit::PolicyScopingNotPerformedError"],
]);
