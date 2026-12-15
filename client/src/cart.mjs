// Browser adapter for the React cart. Only guest data goes into localStorage.
const key = "scholarnet.guest.v1";
const matches = (line, id, format) =>
  line.bookId === id && line.format === format;

export function createCartClient({
  storage = localStorage,
  request = fetch,
  api = "/api",
} = {}) {
  let session = null;

  async function send(path, method = "GET", body, token = session?.token) {
    const response = await request(api + path, {
      method,
      headers: {
        ...(body && { "Content-Type": "application/json" }),
        ...(token && { Authorization: "Bearer " + token }),
      },
      body: JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok)
      throw Object.assign(new Error(result.message), {
        code: result.code,
        status: response.status,
      });
    return result;
  }

  function guest() {
    const raw = storage.getItem(key);
    return raw ? JSON.parse(raw) : { items: [] };
  }

  function write(items) {
    if (items.length > 100) throw new Error("Maximum 100 editions per cart.");
    if (items.length)
      storage.setItem(
        key,
        JSON.stringify({ mergeId: crypto.randomUUID(), items }),
      );
    else storage.removeItem(key);
  }

  async function read() {
    if (session) return (await send("/cart")).cart;
    const items = await Promise.all(
      guest().items.map(async (line) => {
        let book;
        try {
          ({ book } = await send("/books/" + line.bookId));
        } catch (error) {
          if (error.status !== 404) throw error;
        }
        const edition = book?.formats.find(
          (entry) => entry.format === line.format,
        );
        return {
          ...line,
          title: book?.title ?? "Unavailable book",
          author: book?.author ?? "",
          coverUrl: book?.coverUrl ?? null,
          availableCopies: edition?.availableCopies ?? 0,
          issue: !edition
            ? "EDITION_MISSING"
            : line.quantity > edition.availableCopies
              ? "INSUFFICIENT_STOCK"
              : null,
        };
      }),
    );
    return {
      items,
      totalQuantity: items.reduce((sum, item) => sum + item.quantity, 0),
      canCheckout: false,
    };
  }

  async function change(bookId, format, quantity, version) {
    const remove = quantity === undefined;
    if (
      !remove &&
      (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1000000)
    ) {
      throw new Error(
        "Quantity must be a positive whole number within the cart limit.",
      );
    }
    if (session) {
      const path =
        "/cart/items/" +
        encodeURIComponent(bookId) +
        "/" +
        encodeURIComponent(format);
      return (
        await send(path, remove ? "DELETE" : "PUT", { version, quantity })
      ).cart;
    }
    const before = guest();
    const items = before.items.filter((line) => !matches(line, bookId, format));
    if (!remove) {
      const { book } = await send("/books/" + encodeURIComponent(bookId));
      const edition = book.formats.find((entry) => entry.format === format);
      if (!edition || quantity > edition.availableCopies)
        throw new Error("Edition or quantity unavailable.");
      items.push({ bookId: book.id, format, quantity });
    }
    if (session || guest().mergeId !== before.mergeId)
      throw new Error("Cart changed. Please reload.");
    write(items);
    return read();
  }

  async function attach(auth) {
    // Pass the successful login/register response, or a restored token and /auth/me user.
    if (!auth?.token || !auth.user?.id) throw new Error("Missing session.");
    session = auth;
    const pendingKey = key + ".pending." + auth.user.id;
    let cart;
    // A lost acknowledgement belongs to the original account, even on a shared browser.
    const retry = storage.getItem(pendingKey);
    if (retry) {
      const pending = JSON.parse(retry);
      ({ cart } = await send("/cart/merge", "POST", pending));
      storage.removeItem(pendingKey);
      if (guest().mergeId === pending.mergeId) storage.removeItem(key);
    }
    if (session !== auth) throw new Error("Session changed.");
    const batch = guest();
    if (!batch.items.length) return cart ?? read();
    // Retain the exact batch and UUID until the server confirms receipt.
    storage.setItem(pendingKey, JSON.stringify(batch));
    storage.removeItem(key);
    try {
      ({ cart } = await send("/cart/merge", "POST", batch));
      storage.removeItem(pendingKey);
      return cart;
    } catch (error) {
      // Explicit rejection means there was no write. Allow guest corrections.
      if ([400, 404].includes(error.status) && !storage.getItem(key)) {
        storage.setItem(key, JSON.stringify(batch));
        storage.removeItem(pendingKey);
      }
      throw error;
    }
  }

  return {
    read,
    attach,
    // Keep the key for retrying a lost response, including after a tab reload.
    async checkout(cartVersion, attempts = sessionStorage) {
      if (!session) throw new Error("Please sign in first.");
      const attemptKey =
        "scholarnet.checkout." + session.user.id + "." + cartVersion;
      const checkoutKey = attempts.getItem(attemptKey) ?? crypto.randomUUID();
      attempts.setItem(attemptKey, checkoutKey);
      const { order } = await send("/orders", "POST", {
        checkoutKey,
        cartVersion,
      });
      attempts.removeItem(attemptKey);
      return order;
    },
    async getOrder(id) {
      if (!session) throw new Error("Please sign in first.");
      return (await send("/orders/" + encodeURIComponent(id))).order;
    },
    async authenticate(action, credentials) {
      if (!["register", "login"].includes(action))
        throw new Error("Invalid action.");
      const auth = await send("/auth/" + action, "POST", credentials, null);
      // Keep successful authentication usable if the cart import needs a retry.
      try {
        return { ...auth, cart: await attach(auth) };
      } catch (mergeError) {
        return { ...auth, mergeError };
      }
    },
    async add(bookId, format, quantity = 1) {
      if (!Number.isSafeInteger(quantity) || quantity < 1)
        throw new Error("Invalid quantity.");
      const current = session ? await read() : guest();
      const existing = current.items.find((line) =>
        matches(line, bookId, format),
      );
      return change(
        bookId,
        format,
        (existing?.quantity ?? 0) + quantity,
        current.version,
      );
    },
    setQuantity(bookId, format, quantity, version) {
      if (quantity === undefined) throw new Error("Missing quantity.");
      return change(bookId, format, quantity, version);
    },
    remove: (bookId, format, version) =>
      change(bookId, format, undefined, version),
    logout() {
      session = null;
    },
  };
}
