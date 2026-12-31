import { camelize } from "@blazetrails/activesupport";
import { block, fetch } from "@blazetrails/ruby-compat/hash";
import { constDefined } from "@blazetrails/ruby-compat/include";
import { rbInspect, rbModName, rbObjClass } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { Service } from "../service.js";

type ServiceClass = { build(config: { configurator: Configurator; name: string }): Service };

const loadErrors = new Map<string, unknown>();
const services: Record<string, () => Promise<unknown>> = {
  Disk: () => import("./disk-service.js"),
  Mirror: () => import("./mirror-service.js"),
  S3: () => import("./s3-service.js"),
  GCS: () => import("./gcs-service.js"),
};

/** @internal */
export class Configurator {
  readonly configurations: Record<string, Record<string, unknown> | null | undefined>;

  /** @noRailsEquivalent PERMANENT */
  static async load(
    configurations: Record<string, Record<string, unknown> | null | undefined>,
  ): Promise<void> {
    for (const config of Object.values(configurations)) {
      if (config == null) continue;
      const className = String(config.service);
      if (!Object.hasOwn(services, camelize(className))) continue;
      const load = services[camelize(className)];
      loadErrors.delete(className);
      if (constDefined(Service, `${camelize(className)}Service`)) continue;
      try {
        await load();
      } catch (error) {
        if ((error as { code?: unknown }).code !== "ERR_MODULE_NOT_FOUND") throw error;
        loadErrors.set(className, error);
      }
    }
  }

  static build(
    serviceName: string,
    configurations: Record<string, Record<string, unknown> | null | undefined>,
  ): Service {
    return new this(configurations).build(serviceName);
  }

  constructor(configurations: Record<string, Record<string, unknown> | null | undefined>) {
    this.configurations = configurations;
  }

  build(serviceName: string): Service {
    const config = this.configFor(serviceName);
    return this.resolve(fetch<string>(config, "service")).build({
      ...config,
      configurator: this,
      name: serviceName,
    });
  }

  /** @internal */
  inspect(): string {
    const attrs =
      Object.keys(this.configurations).length > 0
        ? ` configurations=[${Object.keys(this.configurations)
            .map((key) => `:${key}`)
            .join(", ")}]`
        : "";
    return `#<${rbModName(rbObjClass(this))}${attrs}>`;
  }

  /** @internal */
  private configFor(name: string): Record<string, unknown> {
    return fetch(
      this.configurations,
      name,
      block(() => {
        throw new RuntimeError(
          `Missing configuration for the :${name} Active Storage service. Configurations available for [${Object.keys(
            this.configurations,
          )
            .map((key) => `:${key}`)
            .join(", ")}]`,
        );
      }),
    );
  }

  /**
   * @internal
   * @inventedArm constDefined — PERMANENT
   */
  private resolve(className: string): ServiceClass {
    if (loadErrors.has(className) || !constDefined(Service, `${camelize(className)}Service`))
      throw new RuntimeError(`Missing service adapter for ${rbInspect(className)}`);
    return constGet(Service, `${camelize(className)}Service`) as ServiceClass;
  }
}

Service.Configurator = Configurator;
