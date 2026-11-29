// Jest-only stand-in for @fastify/middie.
//
// middie 9 depends on path-to-regexp 9, which is ESM-only, and Jest 29 cannot require() ESM.
// Nest's Fastify adapter registers middie at startup only to support Express-style `app.use()`
// middleware, which this app does not use (everything is Fastify plugins, guards and interceptors).
// The real package runs in production and in `npm run contracts`; only the Jest sandbox is stubbed.
// If the app ever adds Nest middleware, tests that cover it must not rely on this shim.
const fp = require("fastify-plugin");

const plugin = fp(
  async function middieStub(fastify) {
    fastify.decorate("use", function use() {
      throw new Error("Express-style middleware is not available under the Jest middie stub");
    });
  },
  { name: "@fastify/middie", fastify: "5.x" },
);

module.exports = plugin;
module.exports.default = plugin;
