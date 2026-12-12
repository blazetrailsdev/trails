import { expect } from "vitest";
import { I18n } from "@blazetrails/activesupport";
import type { TestCase } from "@blazetrails/activesupport/test-case";
import {
  Test,
  _addAssertions,
  _takeAssertions,
} from "@blazetrails/activesupport/testing/assertions";
import { rbFSend } from "@blazetrails/ruby-compat/object";
import { Devise } from "../../lib/index.js";
import { Admin } from "../trails-app/app/active-record/admin.js";
import { User } from "../trails-app/app/active-record/user.js";
import { UserWithValidations } from "../trails-app/app/active-record/user-with-validations.js";
import { UserWithoutEmail } from "../trails-app/app/active-record/user-without-email.js";

type Values = Record<string, unknown>;

export async function swap(
  object: object,
  newValues: Values,
  block: () => void | Promise<void>,
): Promise<void> {
  const oldValues: Values = {};
  try {
    for (const [key, value] of Object.entries(newValues)) {
      oldValues[key] = (object as Values)[key];
      (object as Values)[key] = value;
    }
    clearCachedVariables(newValues);
    await block();
  } finally {
    clearCachedVariables(newValues);
    for (const [key, value] of Object.entries(oldValues)) {
      (object as Values)[key] = value;
    }
  }
}

export function clearCachedVariables(options: Values): void {
  if ("caseInsensitiveKeys" in options || "stripWhitespaceKeys" in options) {
    for (const mapping of Object.values(Devise.mappings)) {
      (mapping.to as unknown as Values)._deviseParameterFilter = null;
    }
  }
}

let emailCount = 0;

export function generateUniqueEmail(): string {
  emailCount += 1;
  return `test${emailCount}@example.com`;
}

export function validAttributes(attributes: Values = {}): Values {
  return {
    username: "usertest",
    email: generateUniqueEmail(),
    password: "12345678",
    passwordConfirmation: "12345678",
    ...attributes,
  };
}

export function newUser(attributes: Values = {}): User {
  return new User(validAttributes(attributes));
}

export function createUser(attributes: Values = {}): Promise<User> {
  return User.createBang(validAttributes(attributes));
}

export function createAdmin(attributes: Values = {}): Promise<Admin> {
  const valid = validAttributes(attributes);
  delete valid.username;
  return Admin.createBang(valid);
}

export function createUserWithoutEmail(attributes: Values = {}): Promise<UserWithoutEmail> {
  return UserWithoutEmail.createBang(validAttributes(attributes));
}

export function createUserWithValidations(attributes: Values = {}): Promise<UserWithValidations> {
  return UserWithValidations.createBang(validAttributes(attributes));
}

export async function swapModelConfig(
  model: object,
  newValues: Values,
  block: () => void | Promise<void>,
): Promise<void> {
  try {
    for (const [key, value] of Object.entries(newValues)) {
      (model as Values)[key] = value;
    }
    await block();
  } finally {
    for (const key of Object.keys(newValues)) {
      delete (model as Values)[`_${key}`];
    }
  }
}

export async function storeTranslations(
  locale: string,
  translations: Values,
  block: () => void | Promise<void>,
): Promise<void> {
  try {
    I18n.availableLocales();
    I18n.backend().storeTranslations(locale, translations);
    await block();
  } finally {
    await I18n.reloadBang();
  }
}

export async function teardown(testCase: TestCase): Promise<void> {
  const assertions = _takeAssertions();
  _addAssertions(assertions);
  testCase.assertions += expect.getState().assertionCalls + assertions;
  const failures = testCase.failures.length;
  for (const hook of Test.TEARDOWN_METHODS) {
    await testCase.captureExceptions(() => rbFSend(testCase, hook));
  }
  if (testCase.failures.length > failures) throw testCase.failures[failures];
}
