const secret = "test-only".repeat(5);
import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createApp } from "../src/app.js";
import { readConfig } from "../src/config/env.js";
import { connectDatabase, disconnectDatabase } from "../src/config/database.js";

async function serve(t, check) {
  const server = createApp({ checkDatabase: check, jwtSecret: secret }).listen(
    0,
    "127.0.0.1",
  );
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return "http://127.0.0.1:" + server.address().port;
}

test("read a local or Atlas configuration with default and custom ports", () => {
  assert.equal(
    readConfig({ JWT_SECRET: secret, MONGODB_URI: "mongodb://localhost/books" })
      .port,
    5000,
  );
  assert.equal(
    readConfig({
      JWT_SECRET: secret,
      PORT: "8080",
      MONGODB_URI: "mongodb+srv://example.org/books",
    }).port,
    8080,
  );
});
test("reject missing URI and invalid ports without revealing credentials", () => {
  assert.throws(() => readConfig({}), /MONGODB_URI/);
  assert.throws(() => readConfig({ MONGODB_URI: "secret" }), {
    message: "Set a valid MONGODB_URI in server/.env.",
  });
  for (const PORT of ["0", "-1", "5000abc", "65536"]) {
    assert.throws(() => readConfig({ PORT }), /PORT/);
  }
});
test("health reports a successful ping", async (t) => {
  const url = await serve(t, async () => true);
  const res = await fetch(url + "/api/health");
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: "ok", database: "connected" });
});
test("health returns 503 for disconnection or a rejected ping", async (t) => {
  for (const check of [
    async () => false,
    async () => {
      throw new Error("secret");
    },
  ]) {
    const res = await fetch((await serve(t, check)) + "/api/health");
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), {
      status: "unavailable",
      database: "disconnected",
    });
  }
});
test("unknown routes and malformed JSON have distinct errors", async (t) => {
  const url = await serve(t);
  assert.equal((await fetch(url + "/missing")).status, 404);
  const res = await fetch(url + "/missing", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{",
  });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).code, "INVALID_JSON");
});
test(
  "live MongoDB ping",
  { skip: !process.env.TEST_MONGODB_URI },
  async (t) => {
    t.after(disconnectDatabase);
    await connectDatabase(process.env.TEST_MONGODB_URI);
    const res = await fetch((await serve(t)) + "/api/health");
    assert.equal(res.status, 200);
  },
);
