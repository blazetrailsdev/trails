import { describe, expect, it } from "vitest";
import { Renderer } from "@blazetrails/ember-cli-trails/html-page/renderer";

describe("HtmlPage::Renderer", () => {
  describe("#render", () => {
    describe("when <head> is present", () => {
      it("injects into the <head>", () => {
        const content = validContent();
        const htmlPage = new Renderer({
          content,
          head: "injected!",
        });

        const rendered = htmlPage.render();

        expect(rendered).toBe(
          "<html><head><title></title>injected!</head><body><h1></h1></body></html>",
        );
      });
    });

    describe("when <body> is present", () => {
      it("injects into the <body>", () => {
        const content = validContent();
        const htmlPage = new Renderer({
          content,
          body: "injected!",
        });

        const rendered = htmlPage.render();

        expect(rendered).toBe(
          "<html><head><title></title></head><body><h1></h1>injected!</body></html>",
        );
      });
    });

    describe("when the page isn't valid", () => {
      it("does nothing", () => {
        const content = "<html></html>";
        const htmlPage = new Renderer({
          content,
          head: "injected!",
          body: "injected!",
        });

        const rendered = htmlPage.render();

        expect(rendered).toBe("<html></html>");
      });
    });

    function validContent(): string {
      return "<html><head><title></title></head><body><h1></h1></body></html>";
    }
  });
});
