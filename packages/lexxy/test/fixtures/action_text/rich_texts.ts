import { FixtureSet } from "@blazetrails/actiontext/fixture-set.js";

export const richTexts = () => ({
  hello_world: {
    record: "hello_world (Post)",
    name: "body",
    body: "<p>Hello everyone</p>",
  },

  hello_james: {
    record: "hello_james (Post)",
    name: "body",
    body: `<p>Hello ${FixtureSet.attachment("people", "james")}</p>`,
  },
});
