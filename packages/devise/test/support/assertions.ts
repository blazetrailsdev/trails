import { expect } from "vitest";
import { isBlank, isPresent } from "@blazetrails/activesupport";
import { ActionMailer } from "@blazetrails/actionmailer";

export function setupMailer(): void {
  ActionMailer.Base.deliveries = [];
}

export function assertBlank(assertion: unknown): void {
  expect(isBlank(assertion)).toBeTruthy();
}

export function assertPresent(assertion: unknown): void {
  expect(isPresent(assertion)).toBeTruthy();
}

export function assertRaiseWithMessage(
  exceptionKlass: new (...args: never[]) => Error,
  message: string,
  block: () => unknown,
): void {
  let exception!: Error;
  expect(() => {
    try {
      block();
    } catch (e) {
      exception = e as Error;
      throw e;
    }
  }).toThrow(exceptionKlass);
  expect(
    exception.message,
    `The expected message was ${message} but your exception throwed ${exception.message}`,
  ).toEqual(message);
}

export async function assertEmailSent(
  address: string | null | (() => unknown),
  block?: () => unknown,
): Promise<void> {
  if (typeof address === "function") [address, block] = [null, address];
  const before = ActionMailer.Base.deliveries.length;
  await block!();
  expect(ActionMailer.Base.deliveries.length).toEqual(before + 1);
  if (isPresent(address)) {
    expect(String(ActionMailer.Base.deliveries.at(-1)!.get("to"))).toEqual(address);
  }
}

export async function assertEmailNotSent(block: () => unknown): Promise<void> {
  const before = ActionMailer.Base.deliveries.length;
  await block();
  expect(ActionMailer.Base.deliveries.length).toEqual(before);
}
