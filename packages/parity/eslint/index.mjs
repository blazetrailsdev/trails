/**
 * `@blazetrails/parity/eslint`: every rule in this directory, as one ESLint
 * plugin object (RFC 0272). A config registers it under `blazetrails` and
 * seats the manifest directory with `configureParityPlugin` first.
 */
import * as path from "path";
import { setManifestDir } from "./manifest-dir.mjs";
import constructorCreatesNoPromise from "./constructor-creates-no-promise.mjs";
import expectedFixtures from "./expected-fixtures.mjs";
import inlinedFromPlacement from "./inlined-from-placement.mjs";
import noFloatingMaybePromise from "./no-floating-maybe-promise.mjs";
import noFreeformComments from "./no-freeform-comments.mjs";
import noGetterCalledAsMethod from "./no-getter-called-as-method.mjs";
import noNativeDate from "./no-native-date.mjs";
import noProcessBypass from "./no-process-bypass.mjs";
import noQSuffixPredicate from "./no-q-suffix-predicate.mjs";
import noRawControlBytes from "./no-raw-control-bytes.mjs";
import noRubyCompatReimplementation from "./no-ruby-compat-reimplementation.mjs";
import noSwallowedRejection from "./no-swallowed-rejection.mjs";
import railsArelTosql from "./rails-arel-tosql.mjs";
import railsCallbackInvocations from "./rails-callback-invocations.mjs";
import railsDeprecatedJsdoc from "./rails-deprecated-jsdoc.mjs";
import railsErrorParity from "./rails-error-parity.mjs";
import railsFileStructureMethodOrder from "./rails-file-structure-method-order.mjs";
import railsPrivateJsdoc from "./rails-private-jsdoc.mjs";
import railsTestNameParity from "./rails-test-name-parity.mjs";
import rubyCompatNeedsMriCitation from "./ruby-compat-needs-mri-citation.mjs";
import testFixtureParity from "./test-fixture-parity.mjs";
import unbackedInternalNeedsReceipt from "./unbacked-internal-needs-receipt.mjs";

export { isManifestAvailable as railsFileStructureManifestAvailable } from "./rails-file-structure-method-order.mjs";
export { isManifestAvailable as railsTestNamesManifestAvailable } from "./rails-test-name-parity.mjs";
export {
  noRubyCompatReimplementationFiles,
  noRubyCompatReimplementationIgnores,
} from "./no-ruby-compat-reimplementation-scope.mjs";
export { sweptFilesInsideUnsweptTrees } from "./no-freeform-comments-scope.mjs";

/**
 * Seats the manifest directory `parityConfig.eslintManifestDir` names,
 * resolved against `rootDir`, the directory holding `parity.config.ts`.
 */
export function configureParityPlugin(parityConfig, rootDir) {
  setManifestDir(path.resolve(rootDir, parityConfig.eslintManifestDir));
}

export default {
  rules: {
    "constructor-creates-no-promise": constructorCreatesNoPromise,
    "expected-fixtures": expectedFixtures,
    "inlined-from-placement": inlinedFromPlacement,
    "no-floating-maybe-promise": noFloatingMaybePromise,
    "no-freeform-comments": noFreeformComments,
    "no-getter-called-as-method": noGetterCalledAsMethod,
    "no-native-date": noNativeDate,
    "no-process-bypass": noProcessBypass,
    "no-q-suffix-predicate": noQSuffixPredicate,
    "no-raw-control-bytes": noRawControlBytes,
    "no-ruby-compat-reimplementation": noRubyCompatReimplementation,
    "no-swallowed-rejection": noSwallowedRejection,
    "rails-arel-tosql": railsArelTosql,
    "rails-callback-invocations": railsCallbackInvocations,
    "rails-deprecated-jsdoc": railsDeprecatedJsdoc,
    "rails-error-parity": railsErrorParity,
    "rails-file-structure-method-order": railsFileStructureMethodOrder,
    "rails-private-jsdoc": railsPrivateJsdoc,
    "rails-test-name-parity": railsTestNameParity,
    "ruby-compat-needs-mri-citation": rubyCompatNeedsMriCitation,
    "test-fixture-parity": testFixtureParity,
    "unbacked-internal-needs-receipt": unbackedInternalNeedsReceipt,
  },
};
