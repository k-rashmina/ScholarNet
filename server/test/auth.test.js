import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes, randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { createApp } from "../src/app.js";
import { readConfig } from "../src/config/env.js";
import { User } from "../src/models/user.js";

const jwtSecret = randomBytes(32).toString("hex");
const uri = process.env.TEST_MONGODB_URI;

async function client(t) {
  const server = createApp({ jwtSecret }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return async (route, body, token) => {
    const result = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/auth/" + route,
      {
        method: body ? "POST" : "GET",
        headers: {
          "Content-Type": "application/json",
          ...(token && { Authorization: "Bearer " + token }),
        },
        body: JSON.stringify(body),
      },
    );
    return { status: result.status, data: await result.json() };
  };
}

test("startup refuses a missing or short secret", () => {
  for (const JWT_SECRET of [undefined, "short"]) {
    assert.throws(
      () => readConfig({ MONGODB_URI: "mongodb://localhost/test", JWT_SECRET }),
      /JWT_SECRET/,
    );
  }
});

test("invalid registration fields are rejected before writing to MongoDB", async (t) => {
  const request = await client(t);
  const valid = {
    name: "Reader",
    email: "reader@example.com",
    password: "Reading-2026",
  };
  for (const extra of [
    { name: "  " },
    { email: "bad" },
    { password: "short" },
    { password: "é".repeat(37) },
    { role: "admin" },
  ]) {
    assert.equal(
      (await request("register", { ...valid, ...extra })).status,
      400,
    );
  }
});

test("profile rejects missing, malformed, expired and incorrectly signed tokens", async (t) => {
  const request = await client(t);
  const claims = {
    iss: "scholarnet-server",
    aud: "scholarnet-client",
    sub: "a".repeat(24),
  };
  for (const token of [
    undefined,
    "bad",
    jwt.sign(claims, jwtSecret, { expiresIn: -1 }),
    jwt.sign(claims, randomBytes(32), { expiresIn: 60 }),
  ]) {
    assert.equal((await request("me", undefined, token)).status, 401);
  }
});

test("MongoDB account lifecycle", { skip: !uri }, async (t) => {
  const dbName = "ScholarNetTest_" + randomUUID().replaceAll("-", "");
  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 5000 });
  t.after(async () => {
    try {
      if (mongoose.connection.name === dbName)
        await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  });
  await User.init();
  const request = await client(t);
  const credentials = { email: "reader@example.com", password: "Reading-2026" };
  const input = {
    ...credentials,
    name: " Reader ",
    email: " Reader@Example.com ",
  };
  const result = await request("register", input);
  assert.equal(result.status, 201);
  const profile = {
    id: result.data.user.id,
    name: "Reader",
    email: credentials.email,
  };
  await t.test(
    "only safe fields are returned and bcrypt stores a hash",
    async () => {
      assert.deepEqual(result.data.user, profile);
      assert.ok(result.data.token);
      const saved = await User.findById(profile.id).select("+passwordHash");
      assert.ok(await bcrypt.compare(credentials.password, saved.passwordHash));
      assert.equal((await User.findById(profile.id)).passwordHash, undefined);
    },
  );
  await t.test("duplicate email ignores case and spaces", async () => {
    assert.equal(
      (await request("register", { ...input, ...credentials })).status,
      409,
    );
    assert.equal(await User.countDocuments(), 1);
  });
  await t.test("incorrect credentials return the same error", async () => {
    const wrong = await request("login", {
      ...credentials,
      password: "Wrong-123",
    });
    const unknown = await request("login", {
      ...credentials,
      email: "other@example.com",
    });
    assert.equal(wrong.status, 401);
    assert.deepEqual(wrong, unknown);
  });
  await t.test("both tokens work and a deleted user loses access", async () => {
    const login = await request("login", credentials);
    assert.equal(login.status, 200);
    assert.deepEqual(login.data.user, profile);
    for (const token of [result.data.token, login.data.token]) {
      const me = await request("me", undefined, token);
      assert.equal(me.status, 200);
      assert.deepEqual(me.data.user, profile);
    }
    await User.deleteOne({ _id: profile.id });
    assert.equal(
      (await request("me", undefined, login.data.token)).status,
      401,
    );
  });
});
