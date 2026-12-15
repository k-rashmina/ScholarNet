import jwt from "jsonwebtoken";
import { User, publicUser } from "../models/user.js";

export function requireAuth(secret) {
  return async (req, res, next) => {
    const reject = () =>
      res.status(401).set("WWW-Authenticate", "Bearer").json({
        success: false,
        code: "UNAUTHORIZED",
        message: "Please sign in again.",
      });

    const token = /^Bearer (\S+)$/i.exec(req.get("authorization") ?? "")?.[1];
    if (!token) return reject();

    let claims;
    try {
      claims = jwt.verify(token, secret, {
        algorithms: ["HS256"],
        issuer: "scholarnet-server",
        audience: "scholarnet-client",
      });
    } catch {
      return reject();
    }

    if (!claims.exp || !/^[a-f0-9]{24}$/i.test(claims.sub)) return reject();

    const user = await User.findById(claims.sub);
    if (!user) return reject();
    req.user = publicUser(user);
    next();
  };
}
