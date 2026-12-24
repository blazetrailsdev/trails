export default {
  "*.{js,jsx,mjs,cjs,ts,tsx}": (files) => {
    const lintable = files.filter((f) => !f.includes("__fixtures__"));
    const cmds = [];
    if (lintable.length > 0) cmds.push(`node scripts/lint-staged-eslint.mjs ${lintable.join(" ")}`);
    cmds.push(`scripts/hook-timed.sh prettier --write ${files.join(" ")}`);
    return cmds;
  },
  "*.{json,json5,jsonc,md,mdx,yml,yaml,css,scss,less,html,htm,vue,svelte,graphql,gql,hbs,handlebars}":
    ["scripts/hook-timed.sh prettier --write --ignore-unknown"],
  "*": ["scripts/hook-timed.sh packages/parity/lib/check-control-bytes.sh"],
};
