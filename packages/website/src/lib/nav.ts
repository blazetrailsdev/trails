import { resolve } from "$app/paths";

export const REPO = "https://github.com/blazetrailsdev/trails";

export const navLeft = [
  { label: "Docs", href: resolve("docs/") },
  { label: "API", href: resolve("docs/api/README") },
  { label: "Playground", href: resolve("playground/") },
];

export const navRight = [
  { label: "Guides", href: resolve("docs/guides/") },
  { label: "❤️ Rails", href: resolve("/loves-rails") },
  { label: "JS native", href: resolve("/is-js-native") },
];
