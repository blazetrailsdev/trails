import { publishedPackages } from "../../src/lib/parity.js";

export default {
  async paths() {
    return (await publishedPackages()).map(({ dir }) => ({ params: { pkg: dir } }));
  },
};
