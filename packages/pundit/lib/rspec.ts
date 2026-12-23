import "./constants.rspec.generated.js";
import { toSentence } from "@blazetrails/activesupport";
import { rbFCaller } from "@blazetrails/ruby-compat/backtrace-location";
import { classModule, extend, include, included } from "@blazetrails/ruby-compat/include";
import { KeyError } from "@blazetrails/ruby-compat/key-error";
import { rbFSend, rbInspect, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { beforeEach, describe, expect } from "vitest";
import { newPolicy } from "./context.js";
import type { PolicyClass } from "./policy-finder.js";

type Description = string | ((user: never, record: never) => string);

interface ExampleMetadata {
  permissions: string[];
  caller: string[];
  focus?: boolean;
}

const exampleMetadata = new Map<string, ExampleMetadata>();

/** @noRailsEquivalent PERMANENT */
export class PermitMatcher {
  /** @internal */
  private _violatingPermissions: string[] = [];
  /** @internal */
  private readonly _user: unknown;
  /** @internal */
  private readonly _record: unknown;
  /** @internal */
  private readonly _example: string | undefined;

  /** @noRailsEquivalent PERMANENT */
  constructor(
    user: unknown,
    record: unknown,
    example: string | undefined = expect.getState().currentTestName,
  ) {
    this._user = user;
    this._record = record;
    this._example = example;
  }

  /** @noRailsEquivalent PERMANENT */
  async matches(policy: PolicyClass): Promise<boolean> {
    const violatingPermissions: string[] = [];
    for (const permission of this.permissions()) {
      const permitted = await rbFSend(newPolicy(policy, this._user, this._record), permission);
      if (permitted == null || permitted === false) violatingPermissions.push(permission);
    }
    this._violatingPermissions = violatingPermissions;
    return violatingPermissions.length === 0;
  }

  /** @noRailsEquivalent PERMANENT */
  async doesNotMatch(policy: PolicyClass): Promise<boolean> {
    const violatingPermissions: string[] = [];
    for (const permission of this.permissions()) {
      const permitted = await rbFSend(newPolicy(policy, this._user, this._record), permission);
      if (permitted != null && permitted !== false) violatingPermissions.push(permission);
    }
    this._violatingPermissions = violatingPermissions;
    return violatingPermissions.length === 0;
  }

  /** @noRailsEquivalent PERMANENT */
  failureMessage(policy: PolicyClass): string {
    return (
      `Expected ${rbObjAsString(policy)} to grant ${toSentence(this.permissions())} on ` +
      `${rbObjAsString(this._record)} but ${toSentence(this._violatingPermissions)} ${this.wasOrWere()} not granted`
    );
  }

  /** @noRailsEquivalent PERMANENT */
  failureMessageWhenNegated(policy: PolicyClass): string {
    return (
      `Expected ${rbObjAsString(policy)} not to grant ${toSentence(this.permissions())} on ` +
      `${rbObjAsString(this._record)} but ${toSentence(this._violatingPermissions)} ${this.wasOrWere()} granted`
    );
  }

  wasOrWere(): string {
    if (this._violatingPermissions.length > 1) {
      return "were";
    } else {
      return "was";
    }
  }

  get description(): string {
    return (
      Matchers.description(this._user, this._record) ??
      `permit ${rbInspect(this._user)} and ${rbInspect(this._record)}`
    );
  }

  currentExample(): ExampleMetadata | undefined {
    return this._example === undefined ? undefined : exampleMetadata.get(this._example);
  }

  permissions(): string[] {
    const metadata = this.currentExample();
    if (metadata === undefined) {
      throw new KeyError(
        "No permissions in example metadata, did you forget to wrap with `permissions :show?, ...`?",
      );
    }
    return metadata.permissions;
  }
}

export class Matchers {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  /** @internal */
  private static _description: Description | null = null;

  static setDescription(description: Description | null): void {
    Matchers._description = description;
  }

  static description(user: unknown, record: unknown): string | null {
    if (typeof Matchers._description === "function") {
      return Matchers._description(user as never, record as never);
    }

    return Matchers._description;
  }

  /** @noRailsEquivalent PERMANENT */
  permit(user: unknown, record: unknown): PermitMatcher {
    return new PermitMatcher(user, record);
  }
}

interface ExampleGroup {
  describe(description: string, metadata: ExampleMetadata, block: () => unknown): unknown;
}

export const DSL = {
  permissions(this: ExampleGroup, ...list: [...string[], () => unknown]): void {
    const block = list.pop() as () => unknown;
    const permissions = list as unknown as string[];
    const metadata: ExampleMetadata = { permissions, caller: rbFCaller() };

    if (permissions.at(-1) === ":focus") {
      permissions.pop();
      metadata.focus = true;
    }

    const description = toSentence(permissions);
    this.describe(description, metadata, () => block.call(this));
  },
};

export const PolicyExampleGroup = {
  [included](base: { metadata: { type?: string } }): void {
    base.metadata.type = "policy";
    extend(base, DSL);
  },
};
include(PolicyExampleGroup, Matchers);

const exampleGroup: ExampleGroup = {
  describe(description, metadata, block) {
    const suite = metadata.focus ? describe.only : describe;
    suite(description, () => {
      beforeEach((context) => {
        exampleMetadata.set(context.expect.getState().currentTestName!, metadata);
      });
      block();
    });
  },
};

/** @noRailsEquivalent PERMANENT */
export function permissions(...list: [...string[], () => unknown]): void {
  DSL.permissions.call(exampleGroup, ...list);
}

/** @noRailsEquivalent PERMANENT */
export function permit(user: unknown, record: unknown): PermitMatcher {
  return Matchers.prototype.permit(user, record);
}

/** @noRailsEquivalent PERMANENT */
export interface PolicyMatchers<R = unknown> {
  toPermit(user: unknown, record: unknown): Promise<R>;
}

declare module "vitest" {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type, unused-imports/no-unused-vars
  interface Matchers<R, T> extends PolicyMatchers<R> {}
}

expect.extend({
  async toPermit(policy: PolicyClass, user: unknown, record: unknown) {
    const { isNot } = this;
    const matcher = new PermitMatcher(user, record, this.currentTestName);
    const matched = isNot ? await matcher.doesNotMatch(policy) : await matcher.matches(policy);
    return {
      pass: isNot ? !matched : matched,
      message: () =>
        isNot ? matcher.failureMessageWhenNegated(policy) : matcher.failureMessage(policy),
    };
  },
});
