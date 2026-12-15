import React, { useEffect, startTransition } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Routes,
  Route,
  Link,
  Navigate,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { BookOpen, ShoppingBag, LogOut } from "lucide-react";
import { LibraryProvider, useLibrary } from "./session";
import { Catalogue, Details } from "./pages/Catalogue";
import { Auth } from "./pages/Auth";
import { Basket, Receipt } from "./pages/Rental";
import "@fontsource/dm-sans/latin-400.css";
import "@fontsource/dm-sans/latin-600.css";
import "@fontsource/dm-sans/latin-700.css";
import "@fontsource/lora/latin-600.css";
import "./styles.css";

function Protected({ children }) {
  const { user } = useLibrary();
  const { pathname } = useLocation();
  return user ? (
    children
  ) : (
    <Navigate replace to={"/login?next=" + encodeURIComponent(pathname)} />
  );
}

function App() {
  const { user, logout, cart, busy } = useLibrary();
  const nav = useNavigate();
  const { pathname, search } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname, search]);
  return (
    <>
      <header>
        <div className="wrap bar">
          <Link className="logo" to="/">
            <BookOpen size={32} strokeWidth={2.2} />
            ScholarNet
          </Link>
          <Link
            className={
              pathname === "/" || pathname.startsWith("/books/")
                ? "nav"
                : "nav inactive"
            }
            to="/"
          >
            Catalogue
          </Link>
          <Link className="bag" to="/cart">
            <ShoppingBag size={19} />
            <span>Cart</span>
            <b>{cart.totalQuantity}</b>
          </Link>
          {user ? (
            <>
              <span className="username">{user.name}</span>
              <button
                className="ghost"
                aria-label="Sign out"
                disabled={busy}
                onClick={() => {
                  startTransition(() => {
                    logout();
                    nav("/", { replace: true });
                  });
                }}
              >
                <LogOut size={17} />
                <span>Sign out</span>
              </button>
            </>
          ) : (
            <Link className="btn compact" to="/login">
              Sign in
            </Link>
          )}
        </div>
      </header>
      <main className="wrap">
        <Routes>
          <Route path="/" element={<Catalogue />} />
          <Route path="/books/:id" element={<Details />} />
          <Route path="/login" element={<Auth key="login" />} />
          <Route path="/register" element={<Auth key="register" register />} />
          <Route path="/cart" element={<Basket key="cart" />} />
          <Route
            path="/checkout"
            element={
              <Protected>
                <Basket key="checkout" checkout />
              </Protected>
            }
          />
          <Route
            path="/orders/:id"
            element={
              <Protected>
                <Receipt />
              </Protected>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <footer className="wrap">
        <strong>ScholarNet</strong>{" "}
        <span>14-day rentals · LKR 100 per copy</span>
      </footer>
    </>
  );
}

createRoot(document.getElementById("root")).render(
  <BrowserRouter>
    <LibraryProvider>
      <App />
    </LibraryProvider>
  </BrowserRouter>,
);
