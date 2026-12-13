import type { AssertionReceipt } from "../../parity/lib/test-compare/assertion-receipts.js";

const RAILS_7_PARAMS = (at: string): AssertionReceipt => ({
  kind: "assert_match",
  value: null,
  as: null,
  reason: `${at} branches on \`Rails::VERSION::MAJOR >= 8\`; the else arm expects Rails 7's \`params.require(...).permit(...)\` / \`params[:id]\` and never runs under Rails 8, the only Rails trails targets, so the port has nothing to assert there.`,
});

export const jbuilder: Record<string, AssertionReceipt[]> = {
  "jbuilder:scaffold_api_controller_generator_test.rb › ScaffoldApiControllerGeneratorTest › controller content":
    [
      RAILS_7_PARAMS("scaffold_api_controller_generator_test.rb:51"),
      RAILS_7_PARAMS("scaffold_api_controller_generator_test.rb:58"),
    ],
  "jbuilder:scaffold_api_controller_generator_test.rb › ScaffoldApiControllerGeneratorTest › handles virtual attributes":
    [RAILS_7_PARAMS("scaffold_api_controller_generator_test.rb:79")],
  "jbuilder:scaffold_controller_generator_test.rb › ScaffoldControllerGeneratorTest › controller content":
    [
      RAILS_7_PARAMS("scaffold_controller_generator_test.rb:67"),
      RAILS_7_PARAMS("scaffold_controller_generator_test.rb:74"),
    ],
  "jbuilder:scaffold_controller_generator_test.rb › ScaffoldControllerGeneratorTest › handles virtual attributes":
    [RAILS_7_PARAMS("scaffold_controller_generator_test.rb:112")],
};
