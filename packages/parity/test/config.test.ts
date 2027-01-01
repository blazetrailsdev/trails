import * as path from "path";
import { describe, expect, it } from "vitest";

import {
  MANIFEST_PACKAGES,
  PACKAGES,
  ROOT_DIR,
  TS_ONLY_PACKAGES,
} from "../lib/api-compare/config.js";
import {
  checkPackageSources,
  enrolledUnits,
  findParityConfig,
  libPathsFromConfig,
  loadPackageParityConfigs,
  mergePackageConventions,
  packageExemptions,
  validatePackageParityConfig,
  loadParityConfig,
  packageRegisterDir,
  packageRubyNamespaces,
  packageRubyRoot,
  packageTestGlobs,
} from "../lib/config.js";
import { SOURCES } from "../../../vendor/sources.js";
import { libPathsManifest } from "../lib/vendored.js";
import { GATED_PACKAGES as ARM_THROW } from "../lib/api-compare/arm-throw-mark.js";
import { GATED_PACKAGES, INLINED_FROM_PACKAGES } from "../lib/api-compare/extra-surface-mark.js";
import { MISSING_TAG_PACKAGES } from "../lib/api-compare/lint-inlined-from.js";
import { GATED_PACKAGES as PARAM_NAMES } from "../lib/api-compare/param-name-mark.js";
import { GATE_ENFORCED_PACKAGES } from "../lib/test-compare/compare.js";
import { activeVersion } from "../lib/vendored-sources.js";
import parityConfig from "../../../parity.config.js";

const FIXTURE = path.join(import.meta.dirname, "fixtures/parity-config");

describe("findParityConfig", () => {
  it("finds the config in the working directory itself", async () => {
    expect(await findParityConfig(FIXTURE)).toBe(path.join(FIXTURE, "parity.config.ts"));
  });

  it("finds the repository's parity.config.ts from inside a package", async () => {
    expect(await findParityConfig(import.meta.dirname)).toBe(
      path.join(ROOT_DIR, "parity.config.ts"),
    );
  });

  it("walks past an app's own parity.config.ts to the repository's", async () => {
    expect(await findParityConfig(path.join(ROOT_DIR, "examples/electron-writebook/app"))).toBe(
      path.join(ROOT_DIR, "parity.config.ts"),
    );
  });

  it("walks past a package's own parity.config.ts to the repository's", async () => {
    expect(await findParityConfig(path.join(ROOT_DIR, "packages/actionpack"))).toBe(
      path.join(ROOT_DIR, "parity.config.ts"),
    );
  });

  it("answers null above every config", async () => {
    expect(await findParityConfig(path.parse(ROOT_DIR).root)).toBeNull();
  });
});

describe("loadParityConfig", () => {
  it("answers the config's default export", async () => {
    const config = await loadParityConfig(FIXTURE);
    expect(config.packages.map((pkg) => pkg.name)).toEqual(["fixture-gem"]);
    expect(packageTestGlobs(config.packages[0])).toEqual([
      "packages/fixture-gem/test/**/*.test.ts",
      "packages/fixture-gem/test/**/behaviors/*-behavior.ts",
    ]);
  });
});

describe("loadPackageParityConfigs", () => {
  it("rejects a package config whose shape is wrong", () => {
    expect(() =>
      validatePackageParityConfig(
        { units: [{ name: "x", tsroot: "y" }], unportedFiles: [{ reason: "r" }] },
        "packages/x/parity.config.ts",
      ),
    ).toThrow(
      [
        "packages/x/parity.config.ts:",
        "  units[0].tsRoot: required",
        "  units[0]: unknown key `tsroot`",
        "  unportedFiles[0]: needs a `pattern` or a `testFile`",
      ].join("\n"),
    );
  });

  it("keeps a package's units together in its own file", async () => {
    const configs = await loadPackageParityConfigs(ROOT_DIR);
    const actionpack = configs.find((c) => c.units.some((u) => u.name === "actiondispatch"))!;
    expect(actionpack.units.map((u) => u.name)).toEqual([
      "actiondispatch",
      "actioncontroller",
      "abstractcontroller",
      "actionpackversion",
    ]);
  });
});

describe("package readers", () => {
  it("reads a fixture package's Ruby root, namespaces and register directory", async () => {
    const config = await loadParityConfig(FIXTURE);
    const [pkg] = config.packages;
    expect(packageRubyRoot(config, FIXTURE, pkg)).toBe(
      path.join(FIXTURE, "vendor/fixture-gem/lib/fixture_gem"),
    );
    expect(packageRubyNamespaces(pkg)).toEqual(["fixturegem"]);
    expect(packageRegisterDir(pkg)).toBe("packages/fixture-gem/parity");
    expect(libPathsFromConfig(config, FIXTURE)).toEqual({
      "fixture-gem": path.join(FIXTURE, "vendor/fixture-gem/lib/fixture_gem"),
    });
  });

  it("defaults each Ruby root to its source package's libPath", () => {
    expect(libPathsFromConfig(parityConfig, ROOT_DIR)).toEqual(libPathsManifest());
  });

  it("defaults the namespaces to the package's own name", () => {
    const arel = parityConfig.packages.find((pkg) => pkg.name === "arel")!;
    expect(packageRubyNamespaces(arel)).toEqual(["arel"]);
    expect(packageRubyRoot(parityConfig, ROOT_DIR, { name: "ts-only", tsRoot: "x" })).toBeNull();
  });
});

describe("parity.config.ts", () => {
  it("gives every compared source package a TS root", () => {
    const named = parityConfig.packages.map((pkg) => pkg.name);
    for (const pkg of PACKAGES) expect(named).toContain(pkg);
  });

  it("marks ruby-compat as its one TS-only package", () => {
    expect([...TS_ONLY_PACKAGES]).toEqual(["ruby-compat"]);
  });

  it("projects privates only onto packages with a Ruby side", () => {
    for (const pkg of MANIFEST_PACKAGES) expect(PACKAGES).toContain(pkg);
  });

  it("names each package once", () => {
    const names = parityConfig.packages.map((pkg) => pkg.name);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe("mergePackageConventions", () => {
  const units = [{ name: "a", tsRoot: "packages/a/lib" }];
  const root = parityConfig.conventions;

  it("appends a package's rows after the root's and leaves repo-wide tables alone", () => {
    const row = { fqn: "A::Shim", reason: "r" };
    const merged = mergePackageConventions({ ...root, rubyOnlyClasses: [] }, [
      { units, conventions: { rubyOnlyClasses: [row] } },
    ]);
    expect(merged.rubyOnlyClasses).toEqual([row]);
    expect(merged.skipGroups).toBe(root.skipGroups);
  });

  it("carries the package-held rows into the root config", () => {
    expect(root.rubyOnlyClasses.map((c) => c.fqn)).toContain("I18n::JSON");
    expect(root.arityOverrideGroups.flatMap((g) => g.names)).toContain("prepare_delete_statement");
  });

  it("refuses a repo-wide table in a package config", () => {
    expect(() =>
      validatePackageParityConfig({ units, conventions: { skipGroups: [] } }, "x.ts"),
    ).toThrow("conventions: unknown or repo-wide key `skipGroups`");
  });
});

describe("package sources and marks", () => {
  const units = [{ name: "arel", tsRoot: "packages/arel/lib" }];
  const rails = activeVersion(SOURCES.find((s) => s.name === "rails")!);

  it("agrees with the root sources", () => {
    expect(() =>
      checkPackageSources(SOURCES, [{ sources: [{ name: "rails", version: rails }], units }]),
    ).not.toThrow();
  });

  it("refuses a source at another version, or a unit whose source is not named", () => {
    expect(() =>
      checkPackageSources(SOURCES, [{ sources: [{ name: "rails", version: "v7.0.0" }], units }]),
    ).toThrow(`arel: source rails is at ${rails}, not v7.0.0`);
    expect(() => checkPackageSources(SOURCES, [{ units }])).toThrow(
      "arel: unit arel is in source rails, not named",
    );
  });

  it("keys the mark files on disk by their register directory", () => {
    expect(parityConfig.marks["packages/arel/parity"]).toContain("param-name");
  });
});

const HELD: Record<string, [Iterable<string>, string]> = {
  inlinedFromBucket: [
    INLINED_FROM_PACKAGES,
    "aasm android-key-attestation arel cbor cose csshttprequest devise-webauthn diagram discard ember-cli-trails ember-cli-trails-assets flipper html-page inertia kaminari kredis omniauth-auth0 omniauth-entra-id omniauth-facebook omniauth-github omniauth-gitlab omniauth-google-oauth2 omniauth-openid-connect omniauth-saml openssl-signature-algorithm rack-contrib state-machines state-machines-activemodel state-machines-activerecord state-machines-audit-trail state-machines-diagram state-machines-graphviz terrapin tpm-key-attestation webauthn",
  ],
  testGates: [
    GATE_ENFORCED_PACKAGES,
    "aasm activerecord android-key-attestation cbor cose devise-webauthn diagram discard ember-cli-trails ember-cli-trails-assets html-page inertia kaminari kredis omniauth-auth0 omniauth-entra-id omniauth-facebook omniauth-github omniauth-gitlab omniauth-google-oauth2 omniauth-openid-connect omniauth-saml openssl-signature-algorithm redis-client state-machines state-machines-activemodel state-machines-activerecord state-machines-audit-trail state-machines-diagram state-machines-graphviz terrapin tpm-key-attestation webauthn",
  ],
  armThrow: [
    ARM_THROW,
    `aasm abstractcontroller actioncable actioncontroller actiondispatch actionpackversion
     actionview activemodel activerecord activerecord-test-support activesupport
     android-key-attestation arel auth-sanitizer bcrypt cbor connection-pool
     controller-testing cose crass csshttprequest dalli devise devise-i18n devise-invitable
     devise-passwordless devise-security devise-two-factor devise-webauthn diagram did-you-mean discard
     email-validator ember-cli-trails ember-cli-trails-assets flipper globalid hashie
     html-page i18n inertia kaminari kredis letter-opener letter-opener-web lines lograge
     logstash-event mysql2 oauth2 omniauth omniauth-auth0 omniauth-entra-id omniauth-facebook
     omniauth-github omniauth-gitlab omniauth-google-oauth2 omniauth-oauth2 omniauth-openid
     omniauth-openid-connect omniauth-rails-csrf-protection omniauth-saml
     openssl-signature-algorithm paper-trail pg pundit rack rack-attack rack-contrib
     rack-openid rack-session rack-test rack-timeout redis redis-client responders rotp
     sanitize snaky-hash sqlite3 state-machines state-machines-activemodel
     state-machines-activerecord state-machines-audit-trail state-machines-diagram
     state-machines-graphviz strong-migrations terrapin thor tpm-key-attestation trails-i18n
     trailties useragent warden webauthn`,
  ],
  paramNames: [
    PARAM_NAMES,
    `aasm abstractcontroller actioncable actioncontroller actiondispatch actionview
     activemodel activerecord activesupport android-key-attestation arel bcrypt builder cbor
     chronic connection-pool cose csshttprequest devise-webauthn diagram did-you-mean discard
     ember-cli-trails ember-cli-trails-assets et-orbi flipper fugit globalid html-page
     inertia kaminari kredis listen marcel mini-magick omniauth-auth0 omniauth-entra-id
     omniauth-facebook omniauth-github omniauth-gitlab omniauth-google-oauth2
     omniauth-openid-connect omniauth-saml openssl-signature-algorithm raabro rack
     rack-contrib rails-dom-testing redis-client state-machines state-machines-activemodel
     state-machines-activerecord state-machines-audit-trail state-machines-diagram
     state-machines-graphviz terrapin tpm-key-attestation trailties useragent webauthn
     zeitwerk`,
  ],
  extraSurface: [
    GATED_PACKAGES,
    `aasm abstractcontroller actioncable actioncontroller actiondispatch actionpackversion
     actionview activemodel activerecord android-key-attestation arel auth-sanitizer autolink
     bcrypt builder cbor chronic connection-pool controller-testing cose crass csshttprequest
     dalli devise devise-i18n devise-invitable devise-passwordless devise-security
     devise-two-factor devise-webauthn diagram did-you-mean discard email-validator ember-cli-trails
     ember-cli-trails-assets et-orbi flipper fugit globalid hashie html-page i18n inertia
     kaminari kredis letter-opener letter-opener-web lines listen lograge logstash-event
     marcel mini-magick oauth2 omniauth omniauth-auth0 omniauth-entra-id omniauth-facebook
     omniauth-github omniauth-gitlab omniauth-google-oauth2 omniauth-oauth2 omniauth-openid
     omniauth-openid-connect omniauth-rails-csrf-protection omniauth-saml
     openssl-signature-algorithm paper-trail pg pundit raabro rack rack-attack rack-cache
     rack-contrib rack-openid rack-session rack-test rack-timeout rackup rails-dom-testing
     redis redis-client responders rotp ruby-compat sanitize snaky-hash state-machines
     state-machines-activemodel state-machines-activerecord state-machines-audit-trail
     state-machines-diagram state-machines-graphviz strong-migrations terrapin thor
     tpm-key-attestation trails-i18n useragent warden webauthn zeitwerk`,
  ],
  inlinedFromTags: [
    MISSING_TAG_PACKAGES,
    `aasm actioncable actioncontroller actiondispatch actionview activejob activerecord
     activesupport android-key-attestation auth-sanitizer cbor connection-pool
     controller-testing cose crass csshttprequest dalli devise devise-i18n devise-invitable
     devise-passwordless devise-security devise-two-factor devise-webauthn diagram discard email-validator
     ember-cli-trails ember-cli-trails-assets flipper hashie html-page i18n inertia kaminari
     kredis letter-opener letter-opener-web lines lograge logstash-event oauth2 omniauth
     omniauth-auth0 omniauth-entra-id omniauth-facebook omniauth-github omniauth-gitlab
     omniauth-google-oauth2 omniauth-oauth2 omniauth-openid omniauth-openid-connect
     omniauth-rails-csrf-protection omniauth-saml openssl-signature-algorithm paper-trail
     pundit rack rack-attack rack-contrib rack-openid rack-test rack-timeout redis
     redis-client responders rotp sanitize snaky-hash state-machines
     state-machines-activemodel state-machines-activerecord state-machines-audit-trail
     state-machines-diagram state-machines-graphviz strong-migrations terrapin thor
     tpm-key-attestation trails-i18n trailties useragent warden webauthn`,
  ],
};

describe("gate exemptions", () => {
  const units = [
    { name: "a", tsRoot: "packages/a/lib" },
    { name: "b", tsRoot: "packages/a/lib/b" },
  ];

  it("enrolls every unit no config exempts", () => {
    const exempt = packageExemptions([
      { units, exempt: { namingShape: "PERMANENT", callArgsNaming: { b: "CONVERGEABLE join-b" } } },
    ]);
    expect(enrolledUnits({ packages: units, exempt }, "namingShape")).toEqual([]);
    expect(enrolledUnits({ packages: units, exempt }, "callArgsNaming")).toEqual(["a"]);
    expect(enrolledUnits({ packages: units, exempt }, "protocolCall")).toEqual(["a", "b"]);
  });

  it("refuses an unknown gate, a unit the config does not hold, and a receipt of another shape", () => {
    const exempt = {
      namingshape: "PERMANENT",
      protocolCall: "CONVERGEABLE",
      protocolDefinition: "CONVERGEABLE join-a because it is hard",
      callArgsNaming: { c: "PERMANENT", a: "later" },
    };
    const receipt = "expected `PERMANENT` or `CONVERGEABLE <story-id>`";
    expect(() => validatePackageParityConfig({ units, exempt }, "x.ts")).toThrow(
      [
        "x.ts:",
        "  exempt: unknown gate `namingshape`",
        `  exempt.protocolCall: ${receipt}`,
        `  exempt.protocolDefinition: ${receipt}`,
        "  exempt.callArgsNaming: no unit `c`",
        `  exempt.callArgsNaming.a: ${receipt}`,
      ].join("\n"),
    );
  });

  it("refuses an extra-surface mode the gate does not have", () => {
    const unit = { ...units[0], extraSurface: "counted" };
    expect(() => validatePackageParityConfig({ units: [unit] }, "x.ts")).toThrow(
      "units[0].extraSurface: expected tagged-only or rowless",
    );
  });

  it("refuses to exempt a unit from the extra-surface gate that sets its mode", () => {
    const moded = [{ ...units[0], extraSurface: "rowless" }, units[1]];
    const check = (extraSurface: unknown) => () =>
      validatePackageParityConfig({ units: moded, exempt: { extraSurface } }, "x.ts");
    const refused = "exempt.extraSurface: `a` sets the mode that gate holds it in";
    expect(check("PERMANENT")).toThrow(refused);
    expect(check({ a: "PERMANENT" })).toThrow(refused);
    expect(check({ b: "PERMANENT" })).not.toThrow();
  });

  it("exempts exactly these units: the set only shrinks", () => {
    const pinned = {
      rubyCompatCalls: ["ruby-compat"],
      callArgsNaming: ["chat", "listen", "ruby-compat"],
      hookDefinition: [
        "abstractcontroller",
        "actioncontroller",
        "actionview",
        "activemodel",
        "activerecord",
        "activesupport",
        "dalli",
        "devise",
        "hashie",
        "jwt",
        "nokogiri",
        "omniauth-oauth2",
        "pagy",
        "paper-trail",
        "rack-session",
        "rails-html-sanitizer",
        "thor",
        "tzinfo",
        "warden",
      ],
      extraSurfaceAllowed: ["ruby-compat"],
    };
    const exempt = Object.entries(parityConfig.exempt)
      .filter(([gate]) => !(gate in HELD))
      .map(([gate, units]) => [gate, Object.keys(units).sort()]);
    expect(Object.fromEntries(exempt)).toEqual(pinned);
  });

  it.each(Object.keys(HELD))("%s holds exactly these units: the set only grows", (gate) => {
    const [held, names] = HELD[gate];
    expect([...held].sort()).toEqual(names.split(/\s+/));
  });
});
