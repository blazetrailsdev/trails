import { EmberCli } from "@blazetrails/ember-cli-trails";

export function isWithoutViteBlueprint(): boolean {
  return !EmberCli.get("my-app-dev-server").paths.isVite();
}

export function devServerOrigin(): Promise<string> {
  return EmberCli.get("my-app-dev-server").devServer().origin();
}

export function stopDevServer(): void {
  const devServer = EmberCli.get("my-app-dev-server").devServer();
  (devServer as unknown as { shell: { stop(): void } }).shell.stop();
}
