import { expect } from "vitest";
import { isBlank, isPresent } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { Devise } from "../../lib/index.js";

interface Delivery {
  notification: string;
  to: unknown;
  args: unknown[];
}

export const deliveries: Delivery[] = [];

function deliver(notification: string) {
  return (record: { email: unknown }, ...args: unknown[]) => ({
    deliverNow: async () => {
      const opts = args.at(-1) as { to?: unknown } | undefined;
      deliveries.push({ notification, to: opts?.to ?? record.email, args });
    },
  });
}

export function setupMailer(): void {
  deliveries.length = 0;
  constSet(Devise, "Mailer", {
    confirmationInstructions: deliver("confirmationInstructions"),
    resetPasswordInstructions: deliver("resetPasswordInstructions"),
    unlockInstructions: deliver("unlockInstructions"),
    emailChanged: deliver("emailChanged"),
    passwordChange: deliver("passwordChange"),
  });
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
  const before = deliveries.length;
  await block!();
  expect(deliveries.length).toEqual(before + 1);
  if (isPresent(address)) {
    expect(String(deliveries.at(-1)!.to)).toEqual(address);
  }
}

export async function assertEmailNotSent(block: () => unknown): Promise<void> {
  const before = deliveries.length;
  await block();
  expect(deliveries.length).toEqual(before);
}
