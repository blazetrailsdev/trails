import { loadParity } from "#lib/parity.ts";
import { EXAMPLE, excerpt, heroPane } from "#lib/samples.ts";

const controller = "app/controllers/feeds-controller.ts";
const client = "app/javascript/api.generated.ts";
const frontend = "app/javascript/feed.ts";

export async function load() {
  const { buildRef } = await loadParity();
  const href = (file: string) => `blob/${buildRef}/${EXAMPLE}/${file}`;
  return {
    panes: [
      {
        title: "Your controller renders JSON.",
        file: controller,
        href: href(controller),
        html: [await excerpt(controller, "ts", "async show()", "}", '"title"')],
      },
      {
        title: "trails writes the client.",
        file: client,
        href: href(client),
        html: [
          await excerpt(client, "ts", "export type Post_", "export type Post_", '"title"'),
          await excerpt(client, "ts", "feeds: {", "},"),
        ],
      },
      {
        title: "The compiler catches the typo.",
        file: frontend,
        href: href(frontend),
        html: [await heroPane(frontend, "feed.ts", "ts")],
      },
    ],
  };
}
