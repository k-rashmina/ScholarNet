import { useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { Eye, EyeOff } from "lucide-react";
import { useLibrary, explain } from "../session";
import { Back } from "../ui";

export function Auth({ register = false }) {
  const { user, busy, signIn } = useLibrary();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [show, toggle] = useState(false);
  const next = params.get("next") || "/";
  const target = /^\/(cart|checkout|orders\/[a-f0-9]{24})$/.test(next)
    ? next
    : "/";
  if (user) return <Navigate replace to={target} />;
  async function submit(event) {
    event.preventDefault();
    setError("");
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    if (
      register &&
      (!fields.name.trim() ||
        new TextEncoder().encode(fields.password).length > 72)
    )
      return setError("Enter a name and a password of at most 72 bytes.");
    try {
      await signIn(register ? "register" : "login", fields);
      navigate(target, { replace: true });
    } catch (e) {
      setError(explain(e));
    }
  }
  return (
    <>
      <Back />
      <section className="auth panel">
        <h1>{register ? "Create an account" : "Welcome back"}</h1>
        <p>
          {target === "/cart"
            ? "Your guest selections will be merged with your saved cart."
            : register
              ? "Join ScholarNet to save your cart and rent books."
              : "Sign in to access your saved cart."}
        </p>
        <form onSubmit={submit}>
          {register && (
            <label>
              Full name
              <input name="name" autoComplete="name" maxLength="100" required />
            </label>
          )}
          <label>
            Email address
            <input name="email" type="email" autoComplete="email" required />
          </label>
          <label>
            Password
            <div className="password">
              <input
                name="password"
                type={show ? "text" : "password"}
                autoComplete={register ? "new-password" : "current-password"}
                required
                minLength={8}
                maxLength={72}
              />
              <button
                type="button"
                aria-label={show ? "Hide password" : "Show password"}
                onClick={() => toggle(!show)}
              >
                {show ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </label>
          {register && <span>Use at least 8 characters.</span>}
          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}
          <button className="primary" disabled={busy}>
            {busy ? "Please wait…" : register ? "Create account" : "Sign in"}
          </button>
        </form>
        <div>
          {register ? "Already registered?" : "New to ScholarNet?"}{" "}
          <Link
            className="link"
            to={
              (register ? "/login" : "/register") +
              "?next=" +
              encodeURIComponent(target)
            }
          >
            {register ? "Sign in" : "Create account"}
          </Link>
        </div>
      </section>
    </>
  );
}
