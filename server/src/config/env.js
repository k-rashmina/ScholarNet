export function readConfig(env = process.env) {
  const port = env.PORT ?? "5000";
  if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535.");
  }

  const mongoUri = env.MONGODB_URI?.trim();
  if (!/^mongodb(?:\+srv)?:\/\/[^\s]+$/.test(mongoUri ?? "")) {
    throw new Error("Set a valid MONGODB_URI in server/.env.");
  }

  const jwtSecret = env.JWT_SECRET?.trim();
  if (!jwtSecret || jwtSecret.length < 32) {
    throw new Error(
      "Set JWT_SECRET to at least 32 random characters in server/.env.",
    );
  }
  return { port: Number(port), mongoUri, jwtSecret };
}
