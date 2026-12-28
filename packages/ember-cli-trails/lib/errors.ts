import { StandardError } from "@blazetrails/ruby-compat/standard-error";

export class BuildError extends StandardError {}

export class DependencyError extends BuildError {}

export class TestFailureError extends StandardError {}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => BuildError, null, "EmberCli::BuildError"],
  [() => DependencyError, null, "EmberCli::DependencyError"],
  [() => TestFailureError, null, "EmberCli::TestFailureError"],
]);
