/** Types the main Worker's default export so tests can call `exports.default.fetch()`. */
declare namespace Cloudflare {
  /** Bindings the Worker (and the tests) can read; DB is the D1 database. */
  interface Env {
    DB: D1Database;
  }
  interface Exports {
    default: { fetch(request: Request | string): Promise<Response> };
  }
}
