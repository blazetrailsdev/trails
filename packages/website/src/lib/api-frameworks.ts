/**
 * The frameworks of the API reference, and the packages each one is made of.
 * The one list behind the `/api/` sidebar, the generated `/api/README` index
 * and TypeDoc's entry points, so a package cannot be documented and unlisted
 * or listed and undocumented. `scripts/api-frameworks.test.ts` holds it
 * against the published packages.
 *
 * Erasable syntax only: `typedoc.config.mjs` and `scripts/api-index.mjs`
 * import this file through Node's type stripping.
 */

export interface ApiPackage {
  /** The directory under `packages/`. */
  dir: string;
  /** Workspace dependencies of `dir` that are listed beneath it instead of on their own. */
  includes?: readonly string[];
}

export interface ApiFramework {
  text: string;
  /** A published package with no API of its own that stands for the whole framework. */
  meta?: string;
  packages: readonly ApiPackage[];
}

export const API_FRAMEWORKS: readonly ApiFramework[] = [
  {
    text: "Trails",
    meta: "trails",
    packages: [
      { dir: "activerecord", includes: ["arel"] },
      { dir: "activemodel" },
      { dir: "activesupport", includes: ["i18n", "tzinfo", "connection-pool"] },
      { dir: "actionpack", includes: ["useragent"] },
      { dir: "actionview", includes: ["builder", "crass", "html-sanitizer"] },
      { dir: "actionmailer" },
      { dir: "actionmailbox" },
      { dir: "actiontext" },
      { dir: "activejob", includes: ["globalid"] },
      { dir: "actioncable" },
      { dir: "activestorage", includes: ["marcel"] },
      { dir: "trailties", includes: ["activerecord-cli"] },
      { dir: "trails-i18n" },
      { dir: "lexxy" },
      { dir: "jbuilder" },
      { dir: "geared-pagination", includes: ["addressable"] },
      { dir: "pagy" },
      { dir: "inertia" },
      { dir: "kaminari" },
      { dir: "autolink" },
      { dir: "controller-testing" },
      { dir: "hashie" },
      { dir: "omniauth" },
      { dir: "omniauth-rails-csrf-protection" },
      { dir: "omniauth-openid" },
      { dir: "omniauth-openid-connect" },
      { dir: "omniauth-saml" },
      { dir: "omniauth-auth0" },
      { dir: "omniauth-gitlab" },
      { dir: "omniauth-entra-id" },
      { dir: "omniauth-google-oauth2" },
      { dir: "omniauth-oauth2" },
      { dir: "omniauth-facebook" },
      { dir: "omniauth-github" },
      { dir: "oauth2" },
      { dir: "cbor" },
      { dir: "webauthn" },
      { dir: "android-key-attestation" },
      { dir: "tpm-key-attestation" },
      { dir: "pundit" },
      { dir: "sanitize" },
      { dir: "flipper" },
      { dir: "dotenv" },
      { dir: "lograge" },
      { dir: "ember-cli-trails" },
      { dir: "letter-opener" },
      { dir: "paper-trail" },
      { dir: "aasm" },
      { dir: "discard" },
      { dir: "strong-migrations" },
      { dir: "state-machines" },
      { dir: "state-machines-activemodel" },
      { dir: "state-machines-activerecord" },
      { dir: "state-machines-audit-trail" },
      { dir: "state-machines-diagram" },
      { dir: "state-machines-graphviz" },
    ],
  },
  {
    text: "Solid",
    packages: [
      { dir: "solid-queue", includes: ["fugit", "et-orbi", "raabro"] },
      { dir: "solid-cache", includes: ["msgpack"] },
      { dir: "solid-cable" },
    ],
  },
  {
    text: "Rack",
    packages: [
      { dir: "rack" },
      { dir: "rackup" },
      { dir: "rack-session" },
      { dir: "rack-test" },
      { dir: "rack-cache" },
      { dir: "rack-cors" },
      { dir: "rack-protection" },
      { dir: "rack-attack" },
      { dir: "rack-timeout" },
      { dir: "rack-contrib" },
      { dir: "rack-proxy" },
      { dir: "redis" },
      { dir: "redis-client" },
    ],
  },
  {
    text: "Devise",
    packages: [
      { dir: "devise", includes: ["warden", "orm-adapter", "responders", "bcrypt"] },
      { dir: "devise-i18n" },
      { dir: "devise-invitable" },
      { dir: "devise-passwordless" },
      { dir: "devise-security" },
      { dir: "devise-two-factor" },
      { dir: "devise-webauthn" },
      { dir: "email-validator" },
      { dir: "rotp" },
    ],
  },
  { text: "Hotwire", packages: [{ dir: "turbo" }, { dir: "stimulus" }] },
  {
    text: "Vite",
    packages: [{ dir: "vite-trails", includes: ["vite-assets"] }, { dir: "vite-plugin-trails" }],
  },
  { text: "Mail", packages: [{ dir: "mail", includes: ["mini-mime", "net-smtp"] }] },
  {
    text: "Nokogiri",
    meta: "libxml2-wasm",
    packages: [{ dir: "nokogiri" }, { dir: "libxml" }],
  },
  {
    text: "Databases",
    packages: [{ dir: "sqlite3" }, { dir: "pg" }, { dir: "mysql2" }, { dir: "dalli" }],
  },
  {
    text: "Images",
    packages: [
      { dir: "image-processing", includes: ["mini-magick"] },
      { dir: "rqrcode", includes: ["rqrcode-core", "chunky-png"] },
    ],
  },
  { text: "Web Push", packages: [{ dir: "web-push", includes: ["jwt"] }] },
  {
    text: "Ruby",
    packages: [
      { dir: "ruby-compat" },
      { dir: "date" },
      { dir: "rake" },
      { dir: "thor" },
      { dir: "zeitwerk" },
      { dir: "listen" },
      { dir: "chronic" },
      { dir: "did-you-mean" },
    ],
  },
  {
    text: "TypeScript",
    packages: [
      { dir: "trails-tsc", includes: ["tsc-core", "tse-compiler"] },
      { dir: "vitest-matchers" },
      { dir: "parity" },
      { dir: "app-parity" },
    ],
  },
];

/** Every meta package, which has no TypeDoc output and gets a page of its own under `/api/`. */
export function apiMetaDirs(frameworks: readonly ApiFramework[] = API_FRAMEWORKS): string[] {
  return frameworks.flatMap((f) => (f.meta === undefined ? [] : [f.meta]));
}

/** Every documented package directory, in sidebar order. */
export function apiPackageDirs(frameworks: readonly ApiFramework[] = API_FRAMEWORKS): string[] {
  return frameworks.flatMap((f) => f.packages.flatMap((p) => [p.dir, ...(p.includes ?? [])]));
}

const apiLink = (dir: string) => `/api/@blazetrails/${dir}/README`;

/** The `/api/` sidebar: one group per framework, a package's included dependencies beneath it. */
export function apiSidebar(frameworks: readonly ApiFramework[] = API_FRAMEWORKS) {
  return frameworks.map((f, i) => ({
    text: f.text,
    collapsed: i > 0,
    items: [
      ...(f.meta === undefined ? [] : [{ text: f.meta, link: apiLink(f.meta) }]),
      ...f.packages.map((p) => ({
        text: p.dir,
        link: apiLink(p.dir),
        ...(p.includes === undefined
          ? {}
          : { items: p.includes.map((dir) => ({ text: dir, link: apiLink(dir) })) }),
      })),
    ],
  }));
}

/** The body of `/api/README`: the same grouping, with each package's description. */
export function apiIndexMarkdown(
  descriptions: ReadonlyMap<string, string | null>,
  frameworks: readonly ApiFramework[] = API_FRAMEWORKS,
): string {
  const line = (dir: string, indent: string) => {
    const description = descriptions.get(dir);
    return `${indent}- [@blazetrails/${dir}](@blazetrails/${dir}/README.md)${description ? `: ${description}` : ""}`;
  };
  const out = ["# API Reference", ""];
  for (const f of frameworks) {
    out.push(`## ${f.text}`, "");
    if (f.meta !== undefined) {
      const description = descriptions.get(f.meta);
      out.push(
        `- [@blazetrails/${f.meta}](@blazetrails/${f.meta}/README.md)${description ? `: ${description}` : ""}`,
      );
    }
    for (const p of f.packages) {
      out.push(line(p.dir, ""));
      for (const dir of p.includes ?? []) out.push(line(dir, "  "));
    }
    out.push("");
  }
  return out.join("\n");
}
