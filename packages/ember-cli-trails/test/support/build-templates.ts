export default async function setup(): Promise<void> {
  const { env: ENV } = await import("@blazetrails/ruby-compat");
  if (ENV["ISOLATION_TEST"] != null) return;
  const { buildTemplates } = await import("@blazetrails/trails-tsc");
  const generators = decodeURIComponent(new URL("../../lib/generators", import.meta.url).pathname);
  const heroku = `${generators}/ember/heroku/templates`;
  await buildTemplates([
    generators,
    `${heroku}/package.json.tse`,
    `${heroku}/yarn.lock.tse`,
    `${heroku}/pnpm-lock.yaml.tse`,
  ]);
}
