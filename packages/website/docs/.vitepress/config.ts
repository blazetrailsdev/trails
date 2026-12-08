import { defineConfig } from "vitepress";
import { publishedPackages } from "../../src/lib/parity.js";

const siteBase = process.env.SITE_BASE ?? "";
const siteRoot = process.env.SITE_ROOT || `https://blazetrails.dev${siteBase}/`;
const packages = await publishedPackages();

const railsGuideSections = [
  "Start Here",
  "Models",
  "Views",
  "Controllers",
  "Other Components",
  "Digging Deeper",
  "Going to Production",
  "Advanced Active Record",
  "Extending Rails",
];

export default defineConfig({
  title: "BlazeTrails",
  description: "Trails API for TypeScript",
  base: `${siteBase}/docs/`,
  outDir: "../build/docs",
  cleanUrls: true,
  // Without this every page inlines the whole page-hash map (381 KB at 5,300
  // pages), which put the site at 2.2 GB against GitHub Pages' 1 GB limit.
  metaChunk: true,
  head: [
    ["link", { rel: "icon", href: `${siteBase}/favicon.png`, type: "image/png" }],
    ["link", { rel: "apple-touch-icon", href: `${siteBase}/apple-touch-icon.png` }],
  ],
  appearance: "force-auto",
  markdown: { theme: "github-dark" },

  themeConfig: {
    siteTitle: false,
    nav: [
      { text: "Docs", link: "/" },
      { text: "Guides", link: "/guides/" },
      { text: "Packages", link: "/packages/" },
      { text: "Examples", link: "/examples" },
      { text: "Website", link: siteRoot, target: "_self" },
      { text: "API Reference", link: "/api/README" },
    ],

    sidebar: {
      "/guides/": [
        {
          text: "Overview",
          items: [
            { text: "Guides", link: "/guides/" },
            { text: "Getting Started", link: "/guides/getting-started" },
            { text: "Trails Idioms", link: "/guides/idioms" },
          ],
        },
        {
          text: "Controllers",
          items: [
            { text: "Action Controller Overview", link: "/guides/action-controller-overview" },
            {
              text: "Action Controller Advanced Topics",
              link: "/guides/action-controller-advanced-topics",
            },
            { text: "Trails Routing from the Outside In", link: "/guides/routing" },
          ],
        },
        {
          text: "Models",
          items: [
            { text: "Active Record Basics", link: "/guides/active-record-basics" },
            { text: "Active Record Migrations", link: "/guides/active-record-migrations" },
            { text: "Active Record Validations", link: "/guides/active-record-validations" },
            { text: "Active Record Callbacks", link: "/guides/active-record-callbacks" },
            { text: "Active Record Associations", link: "/guides/association-basics" },
            { text: "Active Record Query Interface", link: "/guides/active-record-querying" },
            { text: "Active Model Basics", link: "/guides/active-model-basics" },
          ],
        },
        {
          text: "Advanced Active Record",
          items: [
            { text: "Active Record Encryption", link: "/guides/active-record-encryption" },
            {
              text: "Composite Primary Keys",
              link: "/guides/active-record-composite-primary-keys",
            },
            { text: "Multiple Databases", link: "/guides/active-record-multiple-databases" },
            { text: "Active Record and PostgreSQL", link: "/guides/active-record-postgresql" },
          ],
        },
        {
          text: "Views",
          items: [
            { text: "Action View Overview", link: "/guides/action-view-overview" },
            { text: "Action View Helpers", link: "/guides/action-view-helpers" },
            { text: "Action View Form Helpers", link: "/guides/form-helpers" },
            { text: "Layouts and Rendering", link: "/guides/layouts-and-rendering" },
          ],
        },
        {
          text: "Other Components",
          items: [
            {
              text: "Active Support Core Extensions",
              link: "/guides/active-support-core-extensions",
            },
            { text: "Action Mailer Basics", link: "/guides/action-mailer-basics" },
            { text: "Action Mailbox Basics", link: "/guides/action-mailbox-basics" },
            { text: "Action Text Overview", link: "/guides/action-text-overview" },
            { text: "Action Cable Overview", link: "/guides/action-cable-overview" },
            { text: "Active Job Basics", link: "/guides/active-job-basics" },
            { text: "Active Storage Overview", link: "/guides/active-storage-overview" },
          ],
        },
        {
          text: "Digging Deeper",
          items: [
            {
              text: "Active Support Instrumentation",
              link: "/guides/active-support-instrumentation",
            },
            { text: "Testing Trails Applications", link: "/guides/testing" },
            { text: "Using Trails for API-only Applications", link: "/guides/api-app" },
            {
              text: "Debugging Trails Applications",
              link: "/guides/debugging-rails-applications",
            },
            { text: "Configuring Trails Applications", link: "/guides/configuring" },
            { text: "The Trails Command Line", link: "/guides/command-line" },
            {
              text: "Autoloading and Reloading",
              link: "/guides/autoloading-and-reloading-constants",
            },
            { text: "Internationalization (I18n) API", link: "/guides/i18n" },
            { text: "The Trails Initialization Process", link: "/guides/initialization" },
            {
              text: "Working with JavaScript in Trails",
              link: "/guides/working-with-javascript-in-rails",
            },
          ],
        },
        {
          text: "Extending Trails",
          items: [
            { text: "The Basics of Creating Trails Plugins", link: "/guides/plugins" },
            { text: "Trails on Rack", link: "/guides/rails-on-rack" },
            { text: "Getting Started with Engines", link: "/guides/engines" },
            {
              text: "Creating and Customizing Trails Generators & Templates",
              link: "/guides/generators",
            },
            { text: "Trails Application Templates", link: "/guides/rails-application-templates" },
            {
              text: "Threading and Code Execution in Trails",
              link: "/guides/threading-and-code-execution",
            },
          ],
        },
        {
          text: "Going to Production",
          items: [
            {
              text: "Tuning Performance for Deployment",
              link: "/guides/tuning-performance-for-deployment",
            },
            { text: "Caching with Trails: An Overview", link: "/guides/caching-with-rails" },
            { text: "Error Reporting in Trails Applications", link: "/guides/error-reporting" },
            { text: "Securing Trails Applications", link: "/guides/security" },
          ],
        },
        {
          text: "Rails Guides",
          items: railsGuideSections.map((text) => ({
            text,
            link: `/guides/#${text.toLowerCase().replace(/ /g, "-")}`,
          })),
        },
        { text: "Contributing", link: "/guides/#contributing" },
      ],
      "/packages/": [
        {
          text: "Packages",
          items: [
            { text: "All packages", link: "/packages/" },
            ...packages.map(({ dir }) => ({ text: dir, link: `/packages/${dir}` })),
          ],
        },
      ],
      "/api/": [
        {
          text: "Frameworks",
          items: [
            { text: "Arel", link: "/api/@blazetrails/arel/README" },
            { text: "ActiveModel", link: "/api/@blazetrails/activemodel/README" },
            { text: "ActiveRecord", link: "/api/@blazetrails/activerecord/README" },
            { text: "ActiveSupport", link: "/api/@blazetrails/activesupport/README" },
            { text: "ActionPack", link: "/api/@blazetrails/actionpack/README" },
            { text: "ActionView", link: "/api/@blazetrails/actionview/README" },
            { text: "ActionMailer", link: "/api/@blazetrails/actionmailer/README" },
            { text: "ActionMailbox", link: "/api/@blazetrails/actionmailbox/README" },
            { text: "ActionText", link: "/api/@blazetrails/actiontext/README" },
            { text: "ActiveJob", link: "/api/@blazetrails/activejob/README" },
            { text: "ActionCable", link: "/api/@blazetrails/actioncable/README" },
            { text: "ActiveStorage", link: "/api/@blazetrails/activestorage/README" },
            { text: "Trailties", link: "/api/@blazetrails/trailties/README" },
          ],
        },
        {
          text: "Libraries",
          collapsed: true,
          items: [
            { text: "activerecord-cli", link: "/api/@blazetrails/activerecord-cli/README" },
            { text: "addressable", link: "/api/@blazetrails/addressable/README" },
            { text: "autolink", link: "/api/@blazetrails/autolink/README" },
            { text: "bcrypt", link: "/api/@blazetrails/bcrypt/README" },
            { text: "builder", link: "/api/@blazetrails/builder/README" },
            { text: "chronic", link: "/api/@blazetrails/chronic/README" },
            { text: "chunky-png", link: "/api/@blazetrails/chunky-png/README" },
            { text: "date", link: "/api/@blazetrails/date/README" },
            { text: "devise", link: "/api/@blazetrails/devise/README" },
            { text: "did-you-mean", link: "/api/@blazetrails/did-you-mean/README" },
            { text: "et-orbi", link: "/api/@blazetrails/et-orbi/README" },
            { text: "fugit", link: "/api/@blazetrails/fugit/README" },
            { text: "geared-pagination", link: "/api/@blazetrails/geared-pagination/README" },
            { text: "globalid", link: "/api/@blazetrails/globalid/README" },
            { text: "html-sanitizer", link: "/api/@blazetrails/html-sanitizer/README" },
            { text: "i18n", link: "/api/@blazetrails/i18n/README" },
            { text: "image-processing", link: "/api/@blazetrails/image-processing/README" },
            { text: "jbuilder", link: "/api/@blazetrails/jbuilder/README" },
            { text: "jwt", link: "/api/@blazetrails/jwt/README" },
            { text: "libxml-ruby", link: "/api/@blazetrails/libxml-ruby/README" },
            { text: "listen", link: "/api/@blazetrails/listen/README" },
            { text: "mail", link: "/api/@blazetrails/mail/README" },
            { text: "marcel", link: "/api/@blazetrails/marcel/README" },
            { text: "mini-magick", link: "/api/@blazetrails/mini-magick/README" },
            { text: "mini-mime", link: "/api/@blazetrails/mini-mime/README" },
            { text: "msgpack", link: "/api/@blazetrails/msgpack/README" },
            { text: "mysql2", link: "/api/@blazetrails/mysql2/README" },
            { text: "net-smtp", link: "/api/@blazetrails/net-smtp/README" },
            { text: "nokogiri", link: "/api/@blazetrails/nokogiri/README" },
            { text: "orm-adapter", link: "/api/@blazetrails/orm-adapter/README" },
            { text: "pg", link: "/api/@blazetrails/pg/README" },
            { text: "raabro", link: "/api/@blazetrails/raabro/README" },
            { text: "rack", link: "/api/@blazetrails/rack/README" },
            { text: "rack-cache", link: "/api/@blazetrails/rack-cache/README" },
            { text: "rack-cors", link: "/api/@blazetrails/rack-cors/README" },
            { text: "rack-proxy", link: "/api/@blazetrails/rack-proxy/README" },
            { text: "rack-session", link: "/api/@blazetrails/rack-session/README" },
            { text: "rack-test", link: "/api/@blazetrails/rack-test/README" },
            { text: "rackup", link: "/api/@blazetrails/rackup/README" },
            { text: "rake", link: "/api/@blazetrails/rake/README" },
            { text: "responders", link: "/api/@blazetrails/responders/README" },
            { text: "rqrcode", link: "/api/@blazetrails/rqrcode/README" },
            { text: "rqrcode-core", link: "/api/@blazetrails/rqrcode-core/README" },
            { text: "ruby-compat", link: "/api/@blazetrails/ruby-compat/README" },
            { text: "solid-cable", link: "/api/@blazetrails/solid-cable/README" },
            { text: "solid-cache", link: "/api/@blazetrails/solid-cache/README" },
            { text: "solid-queue", link: "/api/@blazetrails/solid-queue/README" },
            { text: "sqlite3", link: "/api/@blazetrails/sqlite3/README" },
            { text: "stimulus", link: "/api/@blazetrails/stimulus/README" },
            { text: "thor", link: "/api/@blazetrails/thor/README" },
            { text: "trails-tsc", link: "/api/@blazetrails/trails-tsc/README" },
            { text: "tsc-core", link: "/api/@blazetrails/tsc-core/README" },
            { text: "tse-compiler", link: "/api/@blazetrails/tse-compiler/README" },
            { text: "turbo", link: "/api/@blazetrails/turbo/README" },
            { text: "tzinfo", link: "/api/@blazetrails/tzinfo/README" },
            { text: "vite-assets", link: "/api/@blazetrails/vite-assets/README" },
            { text: "vite-trails", link: "/api/@blazetrails/vite-trails/README" },
            { text: "vitest-matchers", link: "/api/@blazetrails/vitest-matchers/README" },
            { text: "warden", link: "/api/@blazetrails/warden/README" },
            { text: "web-push", link: "/api/@blazetrails/web-push/README" },
            { text: "zeitwerk", link: "/api/@blazetrails/zeitwerk/README" },
          ],
        },
      ],
    },

    socialLinks: [{ icon: "github", link: "https://github.com/blazetrailsdev/trails" }],

    search: {
      provider: "local",
      options: {
        // Exclude the typedoc-generated API reference from the local
        // search index. Indexing it inflates the search-index chunk to
        // ~17MB and dominates the VitePress bundle phase. The API is
        // navigable via the sidebar; losing in-page search there is the
        // accepted tradeoff for a much smaller, faster build.
        _render(src, env, md) {
          if (env.relativePath?.startsWith("api/")) return "";
          return md.render(src, env);
        },
      },
    },
  },
});
