import { useState, useEffect } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Trash2,
  ShoppingBag,
  CircleCheck,
  CalendarDays,
  Mail,
} from "lucide-react";
import { useLibrary, explain } from "../session";
import { Back, Stepper, Status, useLoad, Cover, money, date } from "../ui";

export function Basket({ checkout = false }) {
  const { cart, user, busy, refresh, change, checkout: place } = useLibrary();
  const nav = useNavigate();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    refresh()
      .catch((e) => setError(explain(e)))
      .finally(() => setLoading(false));
  }, []);
  const rate = cart.unitFeeCents ?? 10000;
  const blocked =
    busy || cart.items.some((line) => line.issue) || !cart.items.length;
  async function edit(line, quantity) {
    setError("");
    try {
      await change(line, quantity);
    } catch (e) {
      setError(explain(e));
    }
  }
  async function confirm() {
    setError("");
    try {
      const order = await place();
      nav("/orders/" + order.id, { replace: true });
    } catch (e) {
      setError(explain(e));
    }
  }
  if (loading) return <Status />;
  return (
    <>
      <Back to={checkout ? "/cart" : "/"}>
        {checkout ? "Back to cart" : "Continue browsing"}
      </Back>
      <h1>{checkout ? "Review your rental" : "Rental cart"}</h1>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {!cart.items.length ? (
        <div className="empty">
          <ShoppingBag />
          <h2>Your cart is empty</h2>
          <Link className="btn" to="/">
            Browse books
          </Link>
        </div>
      ) : (
        <div className="rental">
          <section>
            {cart.items.map((line) => (
              <article key={line.bookId + line.format} className="line">
                <Link
                  to={"/books/" + line.bookId}
                  aria-label={"View " + line.title}
                >
                  <Cover book={line} />
                </Link>
                <div>
                  <h3>{line.title}</h3>
                  <p>
                    {line.format} · {money(rate)} each
                  </p>
                  {line.issue && (
                    <p className="error">
                      {line.availableCopies
                        ? "Only " +
                          line.availableCopies +
                          " available. Reduce the quantity."
                        : "Unavailable. Remove this item."}
                    </p>
                  )}
                  {checkout ? (
                    <span>Quantity {line.quantity}</span>
                  ) : (
                    <div className="inline">
                      <Stepper
                        quantity={line.quantity}
                        max={line.availableCopies}
                        disabled={busy}
                        onChange={(n) => edit(line, n)}
                      />
                      <button
                        className="remove"
                        disabled={busy}
                        onClick={() => edit(line, 0)}
                        aria-label={"Remove " + line.title + " " + line.format}
                      >
                        <Trash2 size={17} />
                        Remove
                      </button>
                    </div>
                  )}
                </div>
                <strong>{money(rate * line.quantity)}</strong>
              </article>
            ))}
          </section>
          <aside className="panel">
            <h2>Rental summary</h2>
            <p className="split">
              Copies <strong>{cart.totalQuantity}</strong>
            </p>
            <p className="split">
              Rental period <strong>14 days</strong>
            </p>
            {checkout && (
              <>
                <p className="split">
                  Due on <strong>{date(Date.now() + 14 * 86400000)}</strong>
                </p>
                <p>
                  Receipt for {user.name}
                  <br />
                  {user.email}
                </p>
              </>
            )}
            <div className="split total">
              Total{" "}
              <strong>
                {money(cart.totalFeeCents ?? cart.totalQuantity * rate)}
              </strong>
            </div>
            {checkout ? (
              <>
                <p>Demo checkout. No payment will be taken.</p>
                <button
                  className="primary"
                  disabled={blocked || !cart.canCheckout}
                  onClick={confirm}
                >
                  {busy ? "Confirming…" : "Confirm rental"}
                  <ArrowRight size={18} />
                </button>
                {!cart.canCheckout && (
                  <Link className="link" to="/cart">
                    Adjust cart
                  </Link>
                )}
              </>
            ) : (
              <button
                disabled={blocked}
                className="primary"
                onClick={() => nav(user ? "/checkout" : "/login?next=/cart")}
              >
                {user ? "Checkout" : "Sign in to checkout"}
                <ArrowRight size={18} />
              </button>
            )}
          </aside>
        </div>
      )}
    </>
  );
}

export function Receipt() {
  const { id } = useParams();
  const { receipt, user } = useLibrary();
  const { data: order, error } = useLoad(id, () => receipt(id));
  if (!order) return <Status error={error} />;
  return (
    <section className="receipt panel">
      <CircleCheck size={44} />
      <h1>Rental confirmed</h1>
      <p>Order ID {order.id}</p>
      <div className="dates">
        <CalendarDays />
        <div>
          Rental date<strong>{date(order.orderDate)}</strong>
        </div>
        <div>
          Due date<strong>{date(order.dueDate)}</strong>
        </div>
      </div>
      {order.items.map((line) => (
        <div className="split entry" key={line.bookId + line.format}>
          <div>
            <strong>{line.title}</strong>
            <br />
            {line.format} × {line.quantity}
          </div>
          <strong>{money(line.quantity * line.unitFeeCents)}</strong>
        </div>
      ))}
      <div className="split total">
        Total rental fee <strong>{money(order.totalFeeCents)}</strong>
      </div>
      <p className="inline">
        <Mail size={19} />
        {order.emailStatus === "sent"
          ? "Confirmation sent for " + user.email
          : order.emailStatus === "failed"
            ? "Email delivery failed. Your rental is confirmed. Save this order ID."
            : "Email confirmation is pending."}
      </p>
      <Link className="btn" to="/">
        Return to catalogue
      </Link>
    </section>
  );
}
