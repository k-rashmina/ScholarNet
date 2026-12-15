import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Minus, Plus, BookOpen } from "lucide-react";
import { explain } from "./session";

export const money = (cents) => "LKR " + (cents / 100).toLocaleString("en-US");
export const date = (value) =>
  new Date(value).toLocaleDateString("en-GB", {
    timeZone: "Asia/Colombo",
    day: "numeric",
    month: "short",
    year: "numeric",
  });

export function useLoad(key, load) {
  const [result, set] = useState({});
  useEffect(() => {
    let active = true;
    load()
      .then((data) => {
        if (active) set({ key, data });
      })
      .catch((e) => {
        if (active) set({ key, error: explain(e) });
      });
    return () => {
      active = false;
    };
  }, [key]);
  return result.key === key ? result : {};
}
export function Status({ error }) {
  return (
    <div className="empty" role={error ? "alert" : "status"}>
      {error || "Loading…"}
      {error && <button onClick={() => location.reload()}>Try again</button>}
    </div>
  );
}
export function Cover({ book }) {
  const [failed, set] = useState(false);
  return !failed && book.coverUrl ? (
    <img alt="" src={book.coverUrl} onError={() => set(true)} />
  ) : (
    <div className="missing">
      <BookOpen />
      {book.title}
    </div>
  );
}
export function Back({ to = "/", children = "Back to catalogue" }) {
  return (
    <Link className="back" to={to}>
      <ArrowLeft size={17} />
      {children}
    </Link>
  );
}
export function Stepper({ quantity, max, onChange, disabled }) {
  return (
    <div className="stepper">
      <button
        aria-label="Decrease quantity"
        disabled={disabled || quantity <= 1 || max < 1}
        onClick={() => onChange(Math.min(max, quantity - 1))}
      >
        <Minus size={16} />
      </button>
      <strong>{quantity}</strong>
      <button
        aria-label="Increase quantity"
        disabled={disabled || quantity >= max}
        onClick={() => onChange(quantity + 1)}
      >
        <Plus size={16} />
      </button>
    </div>
  );
}
