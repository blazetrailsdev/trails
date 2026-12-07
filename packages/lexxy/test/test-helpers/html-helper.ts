import { Nokogiri } from "@blazetrails/nokogiri";

export function normalizeHtml(html: string): string {
  return String(Nokogiri.HTML5.fragment(html).toHtml()).trim();
}
