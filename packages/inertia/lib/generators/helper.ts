import "../constants.helper.generated.js";
import { camelize } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Pathname } from "@blazetrails/ruby-compat/pathname";
import { exit } from "@blazetrails/ruby-compat/process-adapter";
import { Basic } from "@blazetrails/thor/shell/basic";
import type { GeneratedAttribute, NamedBase } from "@blazetrails/trailties/generators";

type HelperHost = NamedBase & {
  classPath(): string[];
  readonly fileName: string;
  controllerClassPath(): string[];
  inertiaComponentName(): string;
};

export const DEFAULT_PACKAGE_PATH = (): Pathname => TopLevel.Trails!.root()!.join("package.json");

export function guessTheDefaultFramework(
  packageJsonPath: Pathname = DEFAULT_PACKAGE_PATH(),
): "react" | "svelte" | "vue" {
  const packageJson = JSON.parse(File.read(String(packageJsonPath))) as {
    dependencies?: Record<string, string>;
  };
  const dependencies = packageJson.dependencies ?? {};

  if (dependencies["@inertiajs/react"] != null) {
    return "react";
  } else if (dependencies["@inertiajs/svelte"] != null) {
    return "svelte";
  } else if (dependencies["@inertiajs/vue3"] != null) {
    return "vue";
  } else {
    new Basic().sayError("Could not determine the Inertia.js framework you are using.");
    return exit(1);
  }
}

export function usesTypescript(): boolean {
  return File.isExist(String(TopLevel.Trails!.root()!.join("tsconfig.json")));
}

export function guessInertiaTemplate(
  packageJsonPath: Pathname = DEFAULT_PACKAGE_PATH(),
): "inertia_templates" | "inertia_tw_templates" {
  if (!File.isExist(String(packageJsonPath))) return "inertia_templates";

  if (File.read(String(packageJsonPath)).includes('"tailwindcss"')) {
    return "inertia_tw_templates";
  } else {
    return "inertia_templates";
  }
}

export function inertiaBasePath(this: HelperHost): string {
  return [...this.classPath(), this["fileName"]].join("/");
}

export function inertiaComponentName(this: HelperHost): string {
  return camelize(this["singularName"]());
}

export function inertiaModelType(this: HelperHost): string {
  return `${this.inertiaComponentName()}Type`;
}

export function inertiaModelFormType(this: HelperHost): string {
  return `${this.inertiaComponentName()}FormType`;
}

export function attributesToSerialize(this: HelperHost): string[] {
  return [
    "id",
    ...this.attributes
      .filter(
        (attribute) =>
          !(attribute.passwordDigest() || attribute.attachment() || attribute.attachments()),
      )
      .map((attribute) => attribute.columnName()),
  ];
}

export function customFormAttributes(this: HelperHost): GeneratedAttribute[] {
  return this.attributes.filter(
    (attribute) => attribute.passwordDigest() || attribute.attachment() || attribute.attachments(),
  );
}

export function omitInputAttributes(this: HelperHost): string[] {
  return [
    "id",
    ...this.attributes
      .filter((attribute) => attribute.attachment() || attribute.attachments())
      .map((attribute) => attribute.columnName()),
  ];
}

export function jsResourcePath(this: HelperHost): string {
  return `${this["routeUrl"]()}/\${${this["singularTableName"]()}.id}`;
}

export function jsEditResourcePath(this: HelperHost): string {
  return `${this["routeUrl"]()}/\${${this["singularTableName"]()}.id}/edit`;
}

export function jsNewResourcePath(this: HelperHost): string {
  return `${this["routeUrl"]()}/new`;
}

export function jsResourcesPath(this: HelperHost): string {
  return this["routeUrl"]();
}

export function tsType(attribute: GeneratedAttribute): string {
  switch (attribute.type) {
    case "float":
    case "decimal":
    case "integer":
      return "number";
    case "boolean":
      return "boolean";
    case "attachment":
      return "{ filename: string; url: string }";
    case "attachments":
      return "{ filename: string; url: string }[]";
    default:
      return "string";
  }
}

export function inputType(attribute: GeneratedAttribute): string {
  switch (attribute.type) {
    case "text":
    case "rich_text":
      return "text_area";
    case "integer":
    case "float":
    case "decimal":
      return "number";
    case "datetime":
    case "timestamp":
    case "time":
      return "datetime-local";
    case "date":
      return "date";
    case "boolean":
      return "checkbox";
    case "attachments":
    case "attachment":
      return "file";
    default:
      return "text";
  }
}

export function defaultValue(attribute: GeneratedAttribute): string {
  switch (attribute.type) {
    case "boolean":
      return "false";
    default:
      return "''";
  }
}

const instanceMethods = {
  inertiaBasePath,
  inertiaComponentName,
  inertiaModelType,
  inertiaModelFormType,
  attributesToSerialize,
  customFormAttributes,
  omitInputAttributes,
  jsResourcePath,
  jsEditResourcePath,
  jsNewResourcePath,
  jsResourcesPath,
  tsType,
  inputType,
  defaultValue,
};

export const Helper = Object.defineProperties(instanceMethods, {
  guessTheDefaultFramework: { value: guessTheDefaultFramework, writable: true },
  usesTypescript: { value: usesTypescript, writable: true },
  guessInertiaTemplate: { value: guessInertiaTemplate, writable: true },
}) as typeof instanceMethods & {
  guessTheDefaultFramework: typeof guessTheDefaultFramework;
  usesTypescript: typeof usesTypescript;
  guessInertiaTemplate: typeof guessInertiaTemplate;
};
