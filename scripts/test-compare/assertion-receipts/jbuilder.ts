import type { AssertionReceipt } from "../assertion-receipts.js";

const PRE_RAILS_8_ID = (file: string, line: number): AssertionReceipt => ({
  kind: "assert_match",
  value: null,
  as: null,
  reason: `jbuilder/v2.14.1/test/${file}:${line} is the \`Rails::VERSION::MAJOR < 8\` arm; trails mirrors Rails 8.0.5.2, so the generator takes the Rails 8 arm (CLAUDE.md, "A branch on Rails::VERSION takes the vendored Rails version's arm")`,
});

export const jbuilder: Record<string, AssertionReceipt[]> = {
  "jbuilder:scaffold_api_controller_generator_test.rb › ScaffoldApiControllerGeneratorTest › controller content":
    [
      PRE_RAILS_8_ID("scaffold_api_controller_generator_test.rb", 43),
      PRE_RAILS_8_ID("scaffold_api_controller_generator_test.rb", 50),
    ],
  "jbuilder:scaffold_api_controller_generator_test.rb › ScaffoldApiControllerGeneratorTest › handles virtual attributes":
    [PRE_RAILS_8_ID("scaffold_api_controller_generator_test.rb", 71)],
  "jbuilder:scaffold_controller_generator_test.rb › ScaffoldControllerGeneratorTest › controller content":
    [
      PRE_RAILS_8_ID("scaffold_controller_generator_test.rb", 57),
      PRE_RAILS_8_ID("scaffold_controller_generator_test.rb", 64),
    ],
  "jbuilder:scaffold_controller_generator_test.rb › ScaffoldControllerGeneratorTest › handles virtual attributes":
    [PRE_RAILS_8_ID("scaffold_controller_generator_test.rb", 102)],
};
