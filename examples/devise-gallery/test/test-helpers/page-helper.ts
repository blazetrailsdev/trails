import { Nokogiri } from "@blazetrails/nokogiri";
import type { ApplicationIntegrationTest } from "../test-helper.ts";

/** Reads the page or the redirect that a test's last request got. */
export function pageOf(t: ApplicationIntegrationTest) {
  const nodes = (selector: string) => [...Nokogiri.HTML5.parse(t.response.body).css(selector)];
  return {
    nodes,
    texts: (selector: string) => nodes(selector).map((node) => node.text()!.trim()),
    /** Who the top of the page says is signed in, such as `user: ada@example.com`. */
    accounts: () => nodes(".site .account span").map((node) => node.text()!.trim()),
    flash: async (key: string) => (await t.flash()).get(key),
  };
}
