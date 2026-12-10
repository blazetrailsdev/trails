import { API_FRAMEWORKS } from "../../src/lib/api-frameworks.js";
import { loadParity, percent } from "../../src/lib/parity.js";

export default {
  async load() {
    const parity = await loadParity();
    const card = (dir: string) => {
      const p = parity.packages.find((x) => x.name === dir);
      return {
        dir,
        description: p?.description ?? null,
        railsCounterpart: p?.railsCounterpart ?? null,
        api: p?.api ? percent(p.api) : null,
      };
    };
    return API_FRAMEWORKS.map((f) => ({
      text: f.text,
      packages: [
        ...(f.meta === undefined ? [] : [{ ...card(f.meta), includes: [] }]),
        ...f.packages.map((p) => ({ ...card(p.dir), includes: p.includes ?? [] })),
      ],
    }));
  },
};
