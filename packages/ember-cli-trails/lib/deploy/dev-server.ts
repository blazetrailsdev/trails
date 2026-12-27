import type { App } from "../app.js";
import { DevServerProxy } from "../dev-server-proxy.js";
import type { DevServer as ViteDevServer } from "../dev-server.js";

export class DevServer {
  static readonly ROOT_RELATIVE_URL = /(\s)(src|href)=(["'])\/(?!\/)/gi;

  private readonly app: App;

  constructor(app: App) {
    this.app = app;
  }

  isMountable(): boolean {
    return true;
  }

  toRack(): DevServerProxy {
    return new DevServerProxy(this.app);
  }

  async indexHtml(): Promise<string> {
    return this.rewriteRootRelativeUrls(await this.devServer().indexHtml());
  }

  /** @internal */
  private devServer(): ViteDevServer {
    return this.app.devServer();
  }

  /** @internal */
  private async rewriteRootRelativeUrls(html: string): Promise<string> {
    const origin = await this.devServer().origin();
    return html.replace(
      DevServer.ROOT_RELATIVE_URL,
      (_match, space: string, attribute: string, quote: string) =>
        `${space}${attribute}=${quote}${origin}/`,
    );
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => DevServer, null, "EmberCli::Deploy::DevServer"]]);
