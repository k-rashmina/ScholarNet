import { createContext, useContext, useState, useEffect, useRef } from "react";
import { createCartClient } from "./cart.mjs";

export async function getJSON(path, options) {
  const response = await fetch("/api" + path, options);
  if (!response.headers.get("content-type")?.includes("application/json"))
    throw Error("Cannot reach ScholarNet. Check the API server and try again.");
  const data = await response.json();
  if (!response.ok)
    throw Object.assign(Error(data.message), { status: response.status });
  return data;
}

export function explain(error) {
  if (error instanceof SyntaxError || error instanceof TypeError)
    return "Connection interrupted. Please try again.";
  if (error.code === "INSUFFICIENT_STOCK")
    return "Stock has changed. Please review the available copies in your cart.";
  if (error.code === "INVALID_INPUT")
    return "Check your name, email and password. Passwords must fit within 72 bytes.";
  return error.message;
}

const Context = createContext(null);
const tokenKey = "scholarnet.token";
const empty = { items: [], totalQuantity: 0 };
export const useLibrary = () => useContext(Context);

export function LibraryProvider({ children }) {
  const [client] = useState(() => createCartClient());
  const [user, setUser] = useState(null);
  const [cart, setCart] = useState(empty);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [warning, setWarning] = useState("");
  const lock = useRef(false);
  const auth = useRef(null);

  function forget() {
    sessionStorage.removeItem(tokenKey);
    auth.current = null;
    client.logout();
    setUser(null);
    setCart(empty);
    setWarning("");
  }
  async function restore() {
    try {
      const token = sessionStorage.getItem(tokenKey);
      if (token) {
        const { user } = await getJSON("/auth/me", {
          headers: { Authorization: "Bearer " + token },
        });
        auth.current = { token, user };
        setUser(user);
        setCart(await client.attach(auth.current));
      } else setCart(await client.read());
      setWarning("");
    } catch (e) {
      if (e.status === 401) forget();
      setWarning(explain(e));
    } finally {
      setReady(true);
    }
  }
  useEffect(() => {
    restore();
  }, []);

  async function run(fn) {
    if (lock.current) throw Error("Another request is in progress.");
    lock.current = true;
    setBusy(true);
    try {
      return await fn();
    } catch (e) {
      if (e.status === 401 && auth.current) {
        forget();
        setWarning("Your session expired. Sign in again.");
      }
      if (e.status === 409)
        await client
          .read()
          .then(setCart)
          .catch(() => {});
      throw e;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function signIn(action, credentials) {
    return run(async () => {
      const result = await client.authenticate(action, credentials);
      auth.current = { user: result.user, token: result.token };
      sessionStorage.setItem(tokenKey, result.token);
      setUser(result.user);
      setCart(result.cart ?? empty);
      setWarning(
        result.mergeError
          ? "Cart sync failed. " + explain(result.mergeError)
          : "",
      );
    });
  }
  const update = (task) =>
    run(async () => {
      const next = await task();
      setCart(next);
      return next;
    });
  const value = {
    user,
    cart,
    busy,
    signIn,
    logout: forget,
    refresh: () => update(() => client.read()),
    add: (id, format, qty) => update(() => client.add(id, format, qty)),
    change: (line, qty) =>
      update(() =>
        qty === 0
          ? client.remove(line.bookId, line.format, cart.version)
          : client.setQuantity(line.bookId, line.format, qty, cart.version),
      ),
    checkout: () =>
      run(async () => {
        const order = await client.checkout(cart.version);
        setCart(empty);
        return order;
      }),
    receipt: (id) => run(() => client.getOrder(id)),
  };
  if (!ready) return <main role="status">Opening ScholarNet…</main>;
  return (
    <Context.Provider value={value}>
      {warning && (
        <div className="warning" role="alert">
          {warning}{" "}
          <button disabled={busy} onClick={() => run(restore)}>
            Retry sync
          </button>
        </div>
      )}
      {children}
    </Context.Provider>
  );
}
