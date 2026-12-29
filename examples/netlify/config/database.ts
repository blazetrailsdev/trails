import "@blazetrails/activerecord/connection-adapters/postgresql-adapter.js";

/**
 * Netlify sets `NETLIFY_DB_URL` in the build and in the function: the main database for a production
 * deploy, and the deploy's own database branch for a preview. Prepared statements are off because
 * every client of `netlify dev`'s database shares one session, where their names collide.
 */
const db = {
  adapter: "postgresql",
  url: process.env.NETLIFY_DB_URL,
  preparedStatements: false,
};
export default { development: db, test: db, production: db };
