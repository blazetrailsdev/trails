import { ActiveModel } from "./namespaces.js";
import * as LintModule from "./lint.js";
import {
  assert,
  assertEqual,
  assertKindOf,
  assertRespondTo,
} from "@blazetrails/activesupport/testing/assertions";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Lint {}

/** @internal */
export function defMethod(
  receiver: object,
  name: string,
  block: (...args: unknown[]) => unknown,
): string {
  Object.defineProperty(receiver, name, {
    value: block,
    writable: true,
    enumerable: true,
    configurable: true,
  });
  return name;
}

/** @internal */
export function model<T>(model: { toModel(): T }): T {
  assertRespondTo(model, "toModel");
  return model.toModel();
}

/** @internal */
export function assertBoolean(result: unknown, name: string): void {
  assert(result === true || result === false, `${name} should be a boolean`);
}

// eslint-disable-next-line @typescript-eslint/no-namespace
export namespace Tests {
  type ToKeyHost = { toKey(): unknown[] | null; isPersisted(): boolean };
  /** @missingRailsArgs model — PERMANENT */
  export function testToKey(input: { toModel(): ToKeyHost }): void {
    assertRespondTo(model(input), "toKey");
    defMethod(model(input), "isPersisted", () => false);
    assert(
      model(input).toKey() == null,
      "to_key should return nil when `persisted?` returns false",
    );
  }

  type ToParamHost = {
    toParam(): string | null;
    toKey(): unknown[] | null;
    isPersisted(): boolean;
  };
  /** @missingRailsArgs model — PERMANENT */
  export function testToParam(input: { toModel(): ToParamHost }): void {
    assertRespondTo(model(input), "toParam");
    defMethod(model(input), "toKey", () => [1]);
    defMethod(model(input), "isPersisted", () => false);
    assert(
      model(input).toParam() == null,
      "to_param should return nil when `persisted?` returns false",
    );
  }

  type ToPartialPathHost = { toPartialPath(): string };
  /** @missingRailsArgs model — PERMANENT */
  export function testToPartialPath(input: { toModel(): ToPartialPathHost }): void {
    assertRespondTo(model(input), "toPartialPath");
    assertKindOf(String, model(input).toPartialPath());
  }

  type PersistedHost = { isPersisted(): boolean };
  /** @missingRailsArgs model — PERMANENT */
  export function testPersisted(input: { toModel(): PersistedHost }): void {
    assertRespondTo(model(input), "isPersisted");
    assertBoolean(model(input).isPersisted(), "persisted?");
  }

  type ModelName = { human(): string; singular: string; plural: string };
  type ModelNamingHost = { modelName: ModelName; constructor: object };
  /**
   * @missingRailsArgs model — PERMANENT
   * @missingRailsArgs assert_respond_to — PERMANENT
   */
  export function testModelNaming(input: { toModel(): ModelNamingHost }): void {
    assertRespondTo(model(input).constructor, "modelName");
    const modelName = (model(input).constructor as { modelName: ModelName }).modelName;
    assertRespondTo(modelName, "toString");
    assertRespondTo(modelName.human(), "toStr");
    assertRespondTo(modelName.singular, "toStr");
    assertRespondTo(modelName.plural, "toStr");

    assertRespondTo(model(input), "modelName");
    assertEqual(
      model(input).modelName,
      (model(input).constructor as { modelName: ModelName }).modelName,
    );
  }

  type ErrorsArefHost = { errors: { get(attribute: string): unknown } };
  /** @missingRailsArgs model — PERMANENT */
  export function testErrorsAref(input: { toModel(): ErrorsArefHost }): void {
    assertRespondTo(model(input), "errors");
    assertEqual([], model(input).errors.get("hello"), "errors#[] should return an empty Array");
  }
}

export const {
  testToKey,
  testToParam,
  testToPartialPath,
  testPersisted,
  testModelNaming,
  testErrorsAref,
} = Tests;

ActiveModel.Lint = LintModule;
