import { ActionMailer } from "@blazetrails/actionmailer";
import { I18n } from "@blazetrails/activesupport";
import { Devise } from "../lib/index.js";
import { User } from "./trails-app/app/models/user.js";

type Attributes = Record<string, unknown>;

export function setupMailer(): void {
  Devise.mailer = "Devise::Mailer";
  ActionMailer.Base.deliveries = [];
}

export async function storeTranslations(
  locale: string,
  translations: Attributes,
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

let emailCount = 0;

export function generateUniqueEmail(): string {
  emailCount += 1;
  return `test${emailCount}@email.com`;
}

export function validAttributes(attributes: Attributes = {}): Attributes {
  return {
    email: generateUniqueEmail(),
    password: "123456",
    passwordConfirmation: "123456",
    ...attributes,
  };
}

export function newUser(attributes: Attributes = {}): User {
  return new User(validAttributes(attributes));
}
