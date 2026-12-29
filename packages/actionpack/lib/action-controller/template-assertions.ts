import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { ActionController } from "../namespaces.js";

export function assertTemplate(options: unknown = {}, message: string | null = null): void {
  throw new NoMethodError(
    'assert_template has been extracted to a gem. To continue using it,\n        add `gem "rails-controller-testing"` to your Gemfile.',
  );
}

export type TemplateAssertions = {
  assertTemplate(options?: unknown, message?: string | null): void;
};

export const TemplateAssertions = { assertTemplate };

ActionController.TemplateAssertions = TemplateAssertions;
