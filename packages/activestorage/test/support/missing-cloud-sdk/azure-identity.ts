import { Configurator } from "@blazetrails/activestorage/service/configurator";
import type { AzureStorageService } from "@blazetrails/activestorage/service/azure-storage-service";

await Configurator.load();

const service = Configurator.build("azure", {
  azure: { service: "AzureStorage", storageAccountName: "account", container: "container" },
}) as AzureStorageService;

let message: string | undefined;
try {
  await (service.client.credential as { getToken(scopes: string): Promise<unknown> }).getToken(
    "https://storage.azure.com/.default",
  );
} catch (error) {
  message = (error as Error).message;
}
const expected =
  'Missing "@azure/identity", which an AzureStorage service without storageAccessKey needs';
if (message !== expected) throw new Error(`expected ${expected}, got ${message}`);
