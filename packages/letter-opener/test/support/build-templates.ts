export default async function setup(): Promise<void> {
  const { env: ENV } = await import("@blazetrails/ruby-compat");
  if (ENV["ISOLATION_TEST"] != null) return;
  const { buildTemplates } = await import("@blazetrails/trails-tsc");
  const templates = decodeURIComponent(new URL("../../lib/templates", import.meta.url).pathname);
  await buildTemplates([`${templates}/default.html.tse`, `${templates}/light.html.tse`]);
}
