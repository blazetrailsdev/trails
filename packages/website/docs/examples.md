---
title: Examples
description: trails applications deployed on a single server, on AWS Lambda, on Netlify and on Cloudflare Workers.
---

# Examples

Each example is a complete trails application in the repository's
[`examples/`](https://github.com/blazetrailsdev/trails/tree/main/examples) directory, with its build and
deployment scripts. Its README records what the target needed and what it does not support yet.

| Example                                                                                            | Runs on                                   | Database                                                   | Infrastructure                                |
| -------------------------------------------------------------------------------------------------- | ----------------------------------------- | ---------------------------------------------------------- | --------------------------------------------- |
| [conduit](https://github.com/blazetrailsdev/trails/tree/main/examples/conduit)                     | one small VM, `trails server` on Node     | SQLite                                                     | shell scripts                                 |
| [serverless-lambda](https://github.com/blazetrailsdev/trails/tree/main/examples/serverless-lambda) | AWS Lambda (`nodejs26.x`), one Vite build | SQLite, or RDS PostgreSQL                                  | Terraform (`aws`)                             |
| [netlify](https://github.com/blazetrailsdev/trails/tree/main/examples/netlify)                     | Netlify Functions, one Vite build         | Netlify Database (PostgreSQL), a branch per deploy preview | `netlify.toml`                                |
| [cloudflare-worker](https://github.com/blazetrailsdev/trails/tree/main/examples/cloudflare-worker) | Cloudflare Workers (`nodejs_compat`)      | PostgreSQL through Hyperdrive                              | Terraform (`cloudflare`, `neon`) and wrangler |
