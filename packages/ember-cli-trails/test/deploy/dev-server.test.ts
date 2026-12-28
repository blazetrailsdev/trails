import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it } from "vitest";
import { stripHeredoc } from "@blazetrails/activesupport";
import type { App } from "@blazetrails/ember-cli-trails/app";
import { DevServer } from "@blazetrails/ember-cli-trails/deploy/dev-server";
import { DevServerProxy } from "@blazetrails/ember-cli-trails/dev-server-proxy";
import { Renderer } from "@blazetrails/ember-cli-trails/html-page/renderer";

describe("EmberCli::Deploy::DevServer", () => {
  describe("#index_html", () => {
    it("rewrites root-relative URLs to the development server's origin", async () => {
      const deploy = buildDeploy({
        indexHtml: stripHeredoc(`
          <!DOCTYPE html>
          <html>
            <head>
              <script type="module" src="/@vite/client"></script>
              <link rel="stylesheet" href="/@embroider/virtual/app.css">
            </head>
            <body>
              <script src="/@embroider/virtual/vendor.js"></script>
              <script type="module" src="/index.html?html-proxy&index=0.js"></script>
            </body>
          </html>
        `),
      });

      const indexHtml = await deploy.indexHtml();

      expect(indexHtml).toInclude(
        `src="http://127.0.0.1:4200/@vite/client"`,
        `href="http://127.0.0.1:4200/@embroider/virtual/app.css"`,
        `src="http://127.0.0.1:4200/@embroider/virtual/vendor.js"`,
        `src="http://127.0.0.1:4200/index.html?html-proxy&index=0.js"`,
      );
    });

    it("rewrites single-quoted attributes", async () => {
      const deploy = buildDeploy({ indexHtml: `<script src='/app/app.js'></script>` });

      const indexHtml = await deploy.indexHtml();

      expect(indexHtml).toBe(`<script src='http://127.0.0.1:4200/app/app.js'></script>`);
    });

    it("leaves document-relative URLs alone", async () => {
      const deploy = buildDeploy({ indexHtml: `<img src="assets/logo.png">` });

      const indexHtml = await deploy.indexHtml();

      expect(indexHtml).toBe(`<img src="assets/logo.png">`);
    });

    it("leaves absolute and protocol-relative URLs alone", async () => {
      const deploy = buildDeploy({
        indexHtml: stripHeredoc(`
          <link rel="stylesheet" href="https://cdn.example.com/app.css">
          <script src="//cdn.example.com/app.js"></script>
        `),
      });

      const indexHtml = await deploy.indexHtml();

      expect(indexHtml).toInclude(
        `href="https://cdn.example.com/app.css"`,
        `src="//cdn.example.com/app.js"`,
      );
    });

    it("leaves attributes that merely end in `src` or `href` alone", async () => {
      const deploy = buildDeploy({ indexHtml: `<meta data-src="/not-a-url">` });

      const indexHtml = await deploy.indexHtml();

      expect(indexHtml).toBe(`<meta data-src="/not-a-url">`);
    });

    it("leaves the encoded configuration meta tag alone", async () => {
      const content = "%7B%22rootURL%22%3A%22%2F%22%7D";
      const deploy = buildDeploy({
        indexHtml: `<meta name="my-app/config/environment" content="${content}" />`,
      });

      const indexHtml = await deploy.indexHtml();

      expect(indexHtml).toContain(content);
    });

    it("returns a string that can be mutated by `HtmlPage::Renderer`", async () => {
      const deploy = buildDeploy({ indexHtml: "<html><head></head><body></body></html>" });

      const indexHtml = await deploy.indexHtml();

      expect(() => new Renderer({ content: indexHtml, head: "!" }).render()).not.toThrow();
    });
  });

  describe("#mountable?", () => {
    it("returns true", () => {
      const deploy = buildDeploy({ indexHtml: "" });

      const mountable = deploy.isMountable();

      expect(mountable).toBe(true);
    });
  });

  describe("#to_rack", () => {
    it("creates a proxy to the development server", () => {
      const deploy = buildDeploy({ indexHtml: "" });

      const rackApp = deploy.toRack();

      expect(rackApp).toBeInstanceOf(DevServerProxy);
      expect(rackApp).toRespondTo("call");
    });
  });

  function buildDeploy({
    indexHtml,
    origin = "http://127.0.0.1:4200",
  }: {
    indexHtml: string;
    origin?: string;
  }): DevServer {
    const devServer = {
      indexHtml: async () => indexHtml,
      origin: async () => origin,
    };

    return new DevServer({ devServer: () => devServer } as unknown as App);
  }
});
