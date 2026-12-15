import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { randomBytes } from "node:crypto";
import { User, publicUser } from "../models/user.js";

const cost = 12;
// Run a comparison even when the email is unknown.
const dummyHash = bcrypt.hash(randomBytes(32).toString("hex"), cost);

export async function register({ name, email, password }) {
  const passwordHash = await bcrypt.hash(password, cost);
  return User.create({ name, email, passwordHash });
}

export async function login({ email, password }) {
  const user = await User.findOne({ email }).select("+passwordHash");
  const matches = await bcrypt.compare(
    password,
    user?.passwordHash ?? (await dummyHash),
  );
  return matches && user ? user : null;
}

export function session(user, secret) {
  const token = jwt.sign({}, secret, {
    subject: user.id,
    issuer: "scholarnet-server",
    audience: "scholarnet-client",
    algorithm: "HS256",
    expiresIn: "1h",
  });
  return { success: true, user: publicUser(user), token };
}
