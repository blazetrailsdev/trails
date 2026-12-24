import { File } from "@blazetrails/ruby-compat/file";

export async function externalizeFrameworkPackages(configPath: string): Promise<void> {
  const config = await File.readAsync(configPath);
  const externalized = config.replace(
    /^ {2}test: \{\n/m,
    "$&    server: { deps: { external: [/\\/packages\\/[^/]+\\/dist\\//] } },\n",
  );
  if (externalized === config) throw new Error(`${configPath} has no \`test\` block`);
  await File.writeAsync(configPath, externalized);
}
