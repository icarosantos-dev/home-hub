/** Types the main Worker's default export so tests can call `exports.default.fetch()`. */
declare namespace Cloudflare {
  interface Exports {
    default: { fetch(request: Request | string): Promise<Response> };
  }
}
