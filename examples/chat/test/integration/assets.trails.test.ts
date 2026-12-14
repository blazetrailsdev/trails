import { beforeEach, describe, expect, it } from "vitest";
import { File } from "@blazetrails/ruby-compat";
import { Trails } from "@blazetrails/trailties";
import { fixture, useIntegrationTest } from "../test-helper.ts";
import type { Room } from "../../app/models/room.ts";

describe("AssetsTest", () => {
  const t = useIntegrationTest();

  const body = async (path: string): Promise<string> => {
    await t().get(path);
    expect(t().response.status).toBe(200);
    return String(await t().response.body);
  };

  const builtAssets = (html: string): string[] =>
    [...html.matchAll(/"(?:https?:\/\/[^/"]+)?(\/vite-test\/[^"]+)/g)].map((m) => m[1]);

  const assertServed = async (paths: string[]): Promise<void> => {
    for (const path of paths) {
      await t().get(path);
      expect(t().response.status, path).toBe(200);
    }
  };

  beforeEach(async () => {
    await t().signIn("david");
  });

  it("the layout's stylesheet and every image it uses are served", async () => {
    const room = await fixture<Room>("rooms", "designers");
    const linked = builtAssets(await body(`/rooms/${room.id}`));
    const stylesheets = linked.filter((path) => path.endsWith(".css"));

    expect(stylesheets.length).toBe(1);
    expect(linked.filter((path) => path.endsWith(".svg")).length).toBeGreaterThan(0);
    await assertServed(linked);

    const stylesheet = await body(stylesheets[0]);
    const urls = [...stylesheet.matchAll(/url\((["']?)(.*?)\1\)/g)].map((m) => m[2]);
    expect(urls.filter((url) => !/^(data:|\/vite-test\/)/.test(url))).toEqual([]);

    const inlined = urls.filter((url) => url.startsWith("data:")).map(decodeURIComponent);
    for (const name of ["cancel", "common-file-text", "remove-circle"]) {
      const svg = File.read(Trails.root()!.join(`app/javascript/images/${name}.svg`).toString());
      const shape = /\sd=["']([^"']+)["']/.exec(svg)![1];
      expect(inlined.filter((url) => url.includes(shape)).length, name).toBeGreaterThan(0);
    }
  });

  it("a sound message's sound is served", async () => {
    const room = await fixture<Room>("rooms", "designers");
    await t().post(t().roomMessagesPath(room, { format: "turbo_stream" }), {
      params: { message: { body: "/play bell", client_message_id: "999" } },
    });
    const linked = builtAssets(await body(`/rooms/${room.id}`));
    const sounds = linked.filter((path) => path.endsWith(".mp3"));

    expect(sounds.length).toBe(1);
    await assertServed(sounds);
  });

  it("the manifest's icons and screenshots are served", async () => {
    const images = builtAssets(await body("/webmanifest.json"));

    expect(images.length).toBeGreaterThanOrEqual(3);
    await assertServed(images);
  });
});
