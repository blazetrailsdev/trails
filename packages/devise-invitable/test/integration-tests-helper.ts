import { getAllByLabelText, getAllByRole } from "@testing-library/dom";
import { IntegrationTest, type TestResponse } from "@blazetrails/actionpack/testing";
import { underscore } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";
import { rbModName } from "@blazetrails/ruby-compat/object";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";
import { JSDOM } from "jsdom";
import { expect } from "vitest";
import type { Admin } from "./trails-app/app/models/admin.js";
import { User } from "./trails-app/app/models/user.js";

type Field = HTMLInputElement;

interface Host extends IntegrationTest {
  _user?: User;
  _doc?: { response: TestResponse; document: Document };
}

export type RouteHelpers = Record<`${string}Path`, (...args: unknown[]) => string>;

declare module "@blazetrails/actionpack/testing" {
  interface IntegrationTest {
    warden(): unknown;
    createFullUser(): Promise<User>;
    signInAsUser(user?: User | Admin | null): Promise<void>;
    /** @internal */
    prependHost(url: string): string;
    readonly doc: Document;
    readonly currentPath: string;
    _recordedUrl?: string;
    visit(url: string): Promise<void>;
    fillIn(name: string, value: string): void;
    clickButton(value: string): Promise<void>;
    submitForm(button: Field): Promise<void>;
    isHasCss(selector: string, options?: { text?: string | RegExp }): boolean;
  }
}

rbModDefineMethod(IntegrationTest, "warden", function (this: Host) {
  return this.request.env["warden"];
});

rbModDefineMethod(IntegrationTest, "createFullUser", async function (this: Host) {
  return (this._user ??= await (async () => {
    const user = (await User.createBang({
      username: "usertest",
      email: "fulluser@test.com",
      password: "123456",
      passwordConfirmation: "123456",
      created_at: Time.now().utc(),
    })) as User;
    await user.confirm();
    return user;
  })());
});

rbModDefineMethod(
  IntegrationTest,
  "signInAsUser",
  async function (this: Host & RouteHelpers, user: User | Admin | null = null) {
    user ??= await this.createFullUser();
    const klass = rbModName(user.constructor)!;
    const resourceName = underscore(klass);
    await this.visit(this[`new${klass}SessionPath`]());
    this.fillIn(`${resourceName}_email`, user.email!);
    this.fillIn(`${resourceName}_password`, user.password!);
    await this.clickButton("Log in");
  },
);

rbModDefineMethod(IntegrationTest, "assertRedirectedTo", function (this: Host, url: string) {
  const session = this.integrationSession;
  expect([301, 302], `Expected status to be 301 or 302, got ${session.status}`).toContain(
    session.status,
  );

  url = this.prependHost(url);
  const location = this.prependHost(session.headers!.get("Location") as string);
  expect(location).toEqual(url);
});

rbModDefineMethod(IntegrationTest, "prependHost", function (this: Host, url: string) {
  if (url[0] === "/") url = `http://${this.request.host}${url}`;
  return url;
});

rbModDefineMethod(IntegrationTest, "doc", {
  get(this: Host): Document {
    if (this._doc?.response !== this.response) {
      const { document } = new JSDOM(this.response.body).window;
      this._doc = { response: this.response, document };
    }
    return this._doc.document;
  },
});

rbModDefineMethod(IntegrationTest, "currentPath", {
  get(this: Host): string {
    return new URL(this._recordedUrl!, "http://www.example.com").pathname;
  },
});

rbModDefineMethod(IntegrationTest, "visit", async function (this: Host, url: string) {
  await this.get(url);
  await followRedirects(this, url);
});

rbModDefineMethod(
  IntegrationTest,
  "fillIn",
  function (this: Host, name: string, value: string): void {
    const field = findField(this.doc, name);
    field.value = value;
    field.setAttribute("value", value);
  },
);

rbModDefineMethod(IntegrationTest, "clickButton", async function (this: Host, value: string) {
  const button = getAllByRole<Field>(this.doc.body, "button").find((b) => b.value === value)!;
  await this.submitForm(button);
});

rbModDefineMethod(IntegrationTest, "submitForm", async function (this: Host, button: Field) {
  const form = button.form!;
  const data = new this.doc.defaultView!.FormData(form, button);
  const params = new URLSearchParams([...data] as [string, string][]).toString();
  const url = form.getAttribute("action")!;
  await this.post(url, { params });
  await followRedirects(this, url);
});

rbModDefineMethod(
  IntegrationTest,
  "isHasCss",
  function (this: Host, selector: string, { text = "" }: { text?: string | RegExp } = {}) {
    return [...this.doc.querySelectorAll(selector)].some((element) => {
      const content = element.textContent.replace(/\s+/g, " ").trim();
      return typeof text === "string" ? content.includes(text) : text.test(content);
    });
  },
);

function findField(doc: Document, name: string): Field {
  const field = doc.getElementById(name);
  if (field != null) return field as Field;
  return getAllByLabelText<Field>(doc.body, new RegExp(`^${regexpEscape(name)}$`, "i"))[0];
}

async function followRedirects(test: Host, url: string): Promise<void> {
  for (;;) {
    const { status, location } = test.response;
    if (status < 200 || status > 499) throw new Error(`${url} answered ${status}`);
    test._recordedUrl = url;
    if (![301, 302, 303, 307].includes(status)) return;
    url = location!;
    await test.get(url);
  }
}
