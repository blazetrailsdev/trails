import { beforeEach, describe, expect, it } from "vitest";
import { fixture, useIntegrationTest } from "../test-helper.ts";
import type { Room } from "../../app/models/room.ts";

const rooms = (label: string) => fixture<Room>("rooms", label);

describe("AssetsTest", () => {
  const t = useIntegrationTest();

  const body = async (path: string): Promise<string> => {
    await t().get(path);
    expect(t().response.status).toBe(200);
    return String(await t().response.body);
  };

  const builtAssets = (html: string): string[] => [
    ...new Set(
      [...html.matchAll(/["(](?:https?:\/\/[^/"]+)?(\/vite-test\/[^")]+)/g)].map((m) => m[1]),
    ),
  ];

  const assertServed = async (paths: string[]): Promise<void> => {
    const statuses: Record<string, number> = {};
    for (const path of paths) {
      await t().get(path);
      statuses[path] = t().response.status;
    }
    expect(statuses).toEqual(Object.fromEntries(paths.map((path) => [path, 200])));
  };

  beforeEach(async () => {
    await t().signIn("david");
  });

  it("the layout's stylesheet and every image it uses are served", async () => {
    const room = await rooms("designers");
    const linked = builtAssets(await body(`/rooms/${room.id}`));
    const stylesheets = linked.filter((path) => path.endsWith(".css"));

    expect(stylesheets.length).toBe(1);
    expect(linked.filter((path) => path.endsWith(".svg")).length).toBeGreaterThan(0);
    await assertServed(linked);

    const inStylesheet = builtAssets(await body(stylesheets[0]));
    await assertServed(inStylesheet);
  });

  it("a sound message's sound is served", async () => {
    const room = await rooms("designers");
    await t().post(t().roomMessagesPath(room, { format: "turbo_stream" }), {
      params: { message: { body: "/play bell", client_message_id: "999" } },
    });
    const sounds = builtAssets(await body(`/rooms/${room.id}`)).filter((path) =>
      path.endsWith(".mp3"),
    );

    expect(sounds.length).toBe(1);
    await assertServed(sounds);
  });

  it("the manifest's icons and screenshots are served", async () => {
    const images = builtAssets(await body("/webmanifest.json"));

    expect(images.length).toBeGreaterThanOrEqual(3);
    await assertServed(images);
  });
});
