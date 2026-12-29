import { DSL } from "@blazetrails/rake";
import { block } from "@blazetrails/ruby-compat/hash";
import { rbFSystem } from "@blazetrails/ruby-compat/kernel-system";

DSL.namespace("inertia-trails", () => {
  DSL.namespace("install", () => {
    DSL.desc("Installs inertia_rails packages and configurations for a React based app");
    DSL.task(
      { react: "environment" },
      block(async () => {
        await rbFSystem("bin/trails g inertia:install --framework react");
      }),
    );
    DSL.desc("Installs inertia_rails packages and configurations for a Vue based app");
    DSL.task(
      { vue: "environment" },
      block(async () => {
        await rbFSystem("bin/trails g inertia:install --framework vue");
      }),
    );
    DSL.desc("Installs inertia_rails packages and configurations for a Svelte based app");
    DSL.task(
      { svelte: "environment" },
      block(async () => {
        await rbFSystem("bin/trails g inertia:install --framework svelte");
      }),
    );
  });
});
