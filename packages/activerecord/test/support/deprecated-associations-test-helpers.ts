import { expect } from "vitest";
import { stub } from "@blazetrails/activesupport/testing/method-call-assertions";
import { rbModName } from "@blazetrails/ruby-compat/object";
import { Deprecation } from "../../lib/associations/deprecation.js";

interface ReportedReflection {
  name: string;
  activeRecord: unknown;
}

/** @internal */
export async function assertDeprecatedAssociation(
  association: string,
  { model, context }: { model: object; context: string },
  block: () => unknown,
): Promise<void> {
  const expectedContext = context;
  let reported = false;
  const mock = (reflection: ReportedReflection, { context }: { context: string }) => {
    if (
      reflection.name === association &&
      reflection.activeRecord === model &&
      expectedContext === context
    ) {
      reported = true;
    }
  };
  await stub(Deprecation, "report", mock, [], async () => {
    await block();
  });
  expect(
    reported,
    `Expected a notification for ${rbModName(model)}#${association}, but got none`,
  ).toBe(true);
}

/** @internal */
export async function assertNotDeprecatedAssociation(
  association: string,
  { model }: { model: object },
  block: () => unknown,
): Promise<void> {
  let reported = false;
  const mock = (reflection: ReportedReflection) => {
    if (reflection.name !== association) return;
    if (reflection.activeRecord !== model) return;
    reported = true;
  };
  await stub(Deprecation, "report", mock, [], async () => {
    await block();
  });
  expect(
    reported,
    `Got a notification for ${rbModName(model)}#${association}, but expected none`,
  ).toBe(false);
}

/** @internal */
export function contextForMethod(methodName: string): string {
  return `the method ${methodName} was invoked`;
}

/** @internal */
export function contextForDependent(): string {
  return ":dependent has a side effect here";
}

/** @internal */
export function contextForTouch(): string {
  return ":touch has a side effect here";
}

/** @internal */
export function contextForThrough(association: string, { model }: { model: object }): string {
  return `referenced as nested association of the through ${rbModName(model)}#${association}`;
}

/** @internal */
export function contextForPreload(): string {
  return "referenced in query to preload records";
}

/** @internal */
export function contextForJoin(): string {
  return "referenced in query to join its table";
}
