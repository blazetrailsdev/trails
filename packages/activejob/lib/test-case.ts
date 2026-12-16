import { runLoadHooks } from "@blazetrails/activesupport";
import { TestCase as ActiveSupportTestCase } from "@blazetrails/activesupport/test-case";
import { include } from "@blazetrails/ruby-compat/include";
import { ActiveJob } from "./namespaces.js";
import { TestHelper } from "./test-helper.js";
import "./constants.test-case.generated.js";

export class TestCase extends ActiveSupportTestCase {}
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface TestCase extends Omit<TestHelper, "beforeSetup" | "afterTeardown"> {}
include(TestCase, TestHelper);

runLoadHooks("active_job_test_case", TestCase);
ActiveJob.TestCase = TestCase;
