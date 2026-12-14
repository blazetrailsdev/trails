import type { AssertionReceipt } from "../../parity/lib/test-compare/assertion-receipts.js";

const reason = (line: string): string =>
  `controllers/template_assertions_test.rb:${line} asserts on the template a \`render file:\` rendered; Rails 8.1 renders a file through \`RawFile\`, which never instruments \`!render_template\` (vendor/rails/v8.1.4.1/actionview/lib/action_view/template/raw_file.rb:20-22)`;

export const controllerTesting: Record<string, AssertionReceipt[]> = {
  "controller-testing:controllers/template_assertions_test.rb › TemplateAssertionsControllerTest › assert template reset between requests":
    [
      { kind: "assert_template", value: null, as: null, reason: reason("183") },
      { kind: "assert_template", value: null, as: null, reason: reason("186") },
    ],
};
