import { useState } from "react";
import {
  Link,
  useLocation,
  useParams,
  useSearchParams,
  useNavigate,
} from "react-router-dom";
import {
  Search,
  ChevronLeft,
  ChevronRight,
  ShoppingBag,
  CalendarDays,
  Check,
  BookOpen,
  X,
} from "lucide-react";
import { useLibrary, getJSON, explain } from "../session";
import { Cover, Back, Stepper, useLoad, Status } from "../ui";

const categories = ["Fiction", "Non-Fiction", "Academic", "Comics"];
const formats = ["Hardcover", "Paperback", "E-Book"];

export function Catalogue() {
  const [params, set] = useSearchParams();
  const url = "/books?" + params;
  const { data, error } = useLoad(url, () => getJSON(url));
  const q = params.get("q") || "";
  const category = params.get("category");
  const available = params.get("availability") === "available";
  function filter(name, value) {
    // BrowserRouter updates the URL before React finishes rendering the next filter.
    const next = new URLSearchParams(window.location.search);
    next.delete("page");
    if (value) next.set(name, value);
    else next.delete(name);
    set(next);
  }
  return (
    <>
      <section className="hero">
        <div>
          <h1>Explore the library</h1>
          <p>Rent a book for 14 days at LKR 100 per copy.</p>
          <form
            key={q}
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              filter("q", e.currentTarget.q.value.trim());
            }}
          >
            <Search size={20} />
            <input
              type="search"
              name="q"
              maxLength={100}
              aria-label="Search catalogue"
              placeholder="Search by title, author or description"
              defaultValue={q}
            />
            <button className="primary" aria-label="Search">
              <span>Search</span>
              <Search size={19} />
            </button>
          </form>
        </div>
        <img src="/shelf.svg" alt="" />
      </section>
      <section aria-label="Filters" className="filters">
        <div className="pills">
          {["All books", ...categories].map((name, i) => (
            <button
              key={name}
              aria-pressed={i === 0 ? !category : category === name}
              onClick={() => filter("category", i ? name : null)}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="options">
          <select
            value={params.get("format") || ""}
            aria-label="Format"
            onChange={(e) => filter("format", e.target.value)}
          >
            <option value="">All formats</option>
            {formats.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
          <label>
            <input
              type="checkbox"
              checked={available}
              onChange={(e) =>
                filter("availability", e.target.checked ? "available" : null)
              }
            />
            Available only
          </label>
        </div>
      </section>
      <div className="summary">
        <span aria-live="polite">
          {data ? data.total + " " + (data.total === 1 ? "book" : "books") : ""}
          {q && " matching “" + q + "”"}
        </span>
        {Array.from(params.keys()).some((k) => k !== "page") && (
          <button className="link" onClick={() => set({})}>
            <X size={14} />
            Clear filters
          </button>
        )}
      </div>
      {!data ? (
        <Status error={error} />
      ) : !data.items.length ? (
        <div className="empty">
          <BookOpen />
          <h2>No books found</h2>
          <button className="primary" onClick={() => set({})}>
            Show all books
          </button>
        </div>
      ) : (
        <>
          <section className="grid" aria-label="Book catalogue">
            {data.items.map((book) => {
              const inStock = book.formats.some(
                (f) =>
                  f.availableCopies > 0 &&
                  (!params.get("format") || params.get("format") === f.format),
              );
              return (
                <Link
                  key={book.id}
                  className="card"
                  to={"/books/" + book.id}
                  state={{
                    from: location.search,
                    format: params.get("format"),
                  }}
                >
                  <div className="mat">
                    <Cover book={book} />
                  </div>
                  <div className="meta">
                    {book.category}
                    <span className={inStock ? "stock" : "out"}>
                      {inStock ? "Available" : "Sold out"}
                    </span>
                  </div>
                  <h2>{book.title}</h2>
                  <p>{book.author}</p>
                </Link>
              );
            })}
          </section>
          <nav className="pagination" aria-label="Pages">
            <button
              aria-label="Previous page"
              disabled={data.page === 1}
              onClick={() => filter("page", data.page - 1)}
            >
              <ChevronLeft />
            </button>
            Page {data.page} of {data.totalPages}
            <button
              aria-label="Next page"
              disabled={data.page >= data.totalPages}
              onClick={() => filter("page", data.page + 1)}
            >
              <ChevronRight />
            </button>
          </nav>
        </>
      )}
    </>
  );
}

export function Details() {
  const { id } = useParams();
  const { state } = useLocation();
  const { data, error } = useLoad(id, () => getJSON("/books/" + id));
  const [format, choose] = useState(state?.format);
  const [qty, setQty] = useState(1);
  const [message, setMessage] = useState("");
  const { add, cart, busy } = useLibrary();
  const navigate = useNavigate();
  const book = data?.book;
  const edition =
    book?.formats.find((f) => f.format === format) ||
    book?.formats.find((f) => f.availableCopies) ||
    book?.formats[0];
  const current =
    cart.items.find((i) => i.bookId === id && i.format === edition?.format)
      ?.quantity || 0;
  const max = (edition?.availableCopies || 0) - current;
  async function submit() {
    try {
      await add(id, edition.format, qty);
      navigate("/cart");
    } catch (e) {
      setMessage(explain(e));
    }
  }
  return (
    <>
      <Back to={"/" + (state?.from || "")} />
      {!book ? (
        <Status error={error} />
      ) : (
        <section className="detail">
          <div className="mat">
            <Cover book={book} />
          </div>
          <div>
            <small>{book.category}</small>
            <h1>{book.title}</h1>
            <p>By {book.author}</p>
            <p className="description">{book.description}</p>
            <h3>Choose a format</h3>
            <div className="editions">
              {book.formats.map((f) => (
                <button
                  key={f.format}
                  aria-pressed={edition === f}
                  onClick={() => {
                    choose(f.format);
                    setQty(1);
                    setMessage("");
                  }}
                >
                  {f.format} {edition === f && <Check size={15} />}
                  <span>
                    {f.availableCopies
                      ? f.availableCopies + " available"
                      : "Sold out"}
                  </span>
                </button>
              ))}
            </div>
            <p className="inline">
              <CalendarDays size={18} />
              14 days · LKR 100 per copy
              {current > 0 && " · " + current + " in cart"}
            </p>
            <div className="actions">
              <Stepper
                quantity={qty}
                max={max}
                onChange={setQty}
                disabled={busy}
              />
              <button
                className="primary"
                onClick={submit}
                disabled={busy || qty > max}
              >
                <ShoppingBag size={18} />
                Add to cart
              </button>
            </div>
            {max <= 0 && (
              <p>
                {current ? (
                  <Link className="link" to="/cart">
                    Review copies in your cart
                  </Link>
                ) : (
                  "This format is sold out."
                )}
              </p>
            )}
            {message && (
              <p className="error" role="alert">
                {message}
              </p>
            )}
          </div>
        </section>
      )}
    </>
  );
}
