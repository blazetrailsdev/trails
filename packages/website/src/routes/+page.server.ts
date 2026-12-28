import { loadParity } from "#lib/parity.ts";
import { EXAMPLE, excerpt, heroPane } from "#lib/samples.ts";

const stops = [
  {
    file: "config/routes.ts",
    lang: "ts",
    from: 'this.resources("posts"',
    to: "});",
    title: "A request arrives",
    rails: "The same resources, member and named routes, in the file you expect.",
    js: "One file lists every URL, where an Express app would scatter app.get calls. Links are generated from it.",
  },
  {
    file: "app/controllers/posts-controller.ts",
    lang: "ts",
    from: "async publish()",
    to: "}",
    title: "A controller answers",
    rails: "Before-actions, strong parameters and redirects, under their Rails names.",
    js: "A handler with a home. Loading the record, filtering input and redirecting are already solved.",
  },
  {
    file: "app/models/post.ts",
    lang: "ts",
    from: 'this.belongsTo("author"',
    to: "this.validates(",
    title: "The model saves",
    rails:
      "Active Record: associations, validations, callbacks, scopes and encryption. You await the query.",
    js: "Where you might use Prisma or Drizzle, plus uploads and rules that live with the data. Types come from your schema.",
  },
  {
    file: "app/views/posts/show.html.tse",
    lang: "erb",
    from: "<%= turboStreamFrom",
    to: "</article>",
    title: "The page renders",
    rails: "ERB’s tags with TypeScript inside, and Turbo Streams for live updates.",
    js: "Server-rendered templates that are type-checked. Prefer React, Svelte or Vue? They plug in through Vite.",
  },
  {
    file: "app/jobs/notify-followers-job.ts",
    lang: "ts",
    from: "async perform(",
    to: "}",
    title: "A job picks up the rest",
    rails: "Active Job, with Solid Queue ported behind it.",
    js: "The background work you might add BullMQ for is in the box, and can run on your database.",
  },
  {
    file: "app/mailers/post-mailer.ts",
    lang: "ts",
    from: "async published(",
    to: "}",
    title: "An email goes out",
    rails: "Action Mailer, templates, previews and all.",
    js: "Nodemailer’s job, with templates checked by the same compiler as your pages.",
  },
];

export async function load() {
  const { tests, buildRef } = await loadParity();
  return {
    tests,
    example: `tree/${buildRef}/examples`,
    caught: await heroPane("app/controllers/posts-controller.ts", "posts-controller.ts", "ts"),
    stops: await Promise.all(
      stops.map(async ({ file, lang, from, to, ...copy }) => ({
        ...copy,
        file,
        href: `blob/${buildRef}/${EXAMPLE}/${file}`,
        html: await excerpt(file, lang, from, to),
      })),
    ),
  };
}
