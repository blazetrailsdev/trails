import { beforeEach, describe, it } from "vitest";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import { InstallGenerator } from "../lib/generators/devise-security/install-generator.js";

class TestInstallGenerator extends TestCase {}
TestInstallGenerator.tests(InstallGenerator);
TestInstallGenerator.destination(Dir.mktmpdir());
registerSpecType(/^TestInstallGenerator$/, TestInstallGenerator);
let t: TestCase;

beforeEach((context) => {
  t = context.testCase as TestCase;
  t.prepareDestination();
});

describe("TestInstallGenerator", () => {
  it("Assert all files are properly created", async () => {
    await t.runGenerator();
    await t.assertFile("config/initializers/devise-security.ts");
    await t.assertFile("config/locales/devise.security-extension.by.ts");
    await t.assertFile("config/locales/devise.security-extension.cs.ts");
    await t.assertFile("config/locales/devise.security-extension.de.ts");
    await t.assertFile("config/locales/devise.security-extension.en.ts");
    await t.assertFile("config/locales/devise.security-extension.es.ts");
    await t.assertFile("config/locales/devise.security-extension.fa.ts");
    await t.assertFile("config/locales/devise.security-extension.fr.ts");
    await t.assertFile("config/locales/devise.security-extension.hi.ts");
    await t.assertFile("config/locales/devise.security-extension.it.ts");
    await t.assertFile("config/locales/devise.security-extension.ja.ts");
    await t.assertFile("config/locales/devise.security-extension.nl.ts");
    await t.assertFile("config/locales/devise.security-extension.pt.ts");
    await t.assertFile("config/locales/devise.security-extension.ru.ts");
    await t.assertFile("config/locales/devise.security-extension.tr.ts");
    await t.assertFile("config/locales/devise.security-extension.uk.ts");
    await t.assertFile("config/locales/devise.security-extension.zh-CN.ts");
    await t.assertFile("config/locales/devise.security-extension.zh-TW.ts");
  });
});
