# ScholarNet

ScholarNet is a MERN library app. Guests can search the catalogue, filter titles and add books to a cart. Signing in or registering merges the guest cart into the account. Members can review a mock rental, confirm it and view a private receipt. The API updates stock in a MongoDB transaction and sends a confirmation through Nodemailer.

## Run the app

The client and server have separate npm packages. For a fresh installation follow the server and catalogue setup below first. For an existing installation, keep your server/.env, local covers and database. The full project pins Rollup to @rollup/wasm-node for Windows compatibility. Run `npm ci` in client when the client lockfile changes.

### Quick start for reviewers

1. Use Node.js 24. In server run `npm ci`, copy .env.example to .env and configure MONGODB_URI and JWT_SECRET as described below. Use an empty development database on Atlas or a replica set for checkout.
2. In server run `npm run seed:demo` once to create the 20-book catalogue with original placeholder artwork. The command generates temporary PNGs, sends them through the same Multer and GridFS upload flow and deletes the temporary files. Stored images persist in MongoDB.
3. Start the three processes below. Register a new account in the browser with a test address and a password of at least eight characters. The local SMTP preview captures confirmation emails on this computer.

Run each row in a separate terminal from the indicated folder.

| Folder | Commands | Purpose |
| --- | --- | --- |
| server | `npm run dev` | Start Express on port 5000 |
| server | `npm run mail:preview` | Capture local confirmation emails when using the default SMTP settings |
| client | `npm ci` then `npm run dev` | Install the client and open http://localhost:5173 |

Vite proxies /api to http://127.0.0.1:5000 in development and preview. If the API uses another port, set the target before starting Vite, for example `$env:API_TARGET="http://127.0.0.1:5001"` in PowerShell. Keep database and email credentials on the server. To check the production build run `npm run build` then `npm run preview` from client and open the URL printed by Vite.

### Walkthrough

1. Open `/`, search for a title and try the category, format and availability filters.
2. Open `/books/:id`, choose an available format, add a copy and refresh `/cart` to check guest persistence.
3. From the cart use `/login` or `/register`. Verify the selected book is still present and adjust its quantity.
4. Review the rental at `/checkout`. Confirming it consumes stock, so use test inventory for demonstrations.
5. Refresh the receipt at `/orders/:id` and check the email preview. Sign out and revisit the receipt to verify the sign-in prompt.

## Server setup

Use Node.js 24 with npm. From the extracted scholarnet folder run the following commands.

```sh
cd server
npm ci
node -p "require('node:crypto').randomBytes(32).toString('hex')"
```

Keep your existing server/.env when upgrading. For a new setup copy .env.example to .env in server with `Copy-Item .env.example .env` in PowerShell or `cp .env.example .env` on macOS or Linux.

1. Paste the generated value after JWT_SECRET= in .env. Use a separate secret from your database password. Changing the signing secret invalidates existing tokens.
2. For scholarnet-cluster01, use the exact Atlas driver URI in MONGODB_URI with /ScholarNetDB before the query string. Retain the Atlas connection options. Use a database user with read/write access to ScholarNetDB, encode special characters in credentials and allow your current IP in Atlas. The example file defaults to a running local MongoDB instance.
3. Run `npm run dev` from server. Restart after changing .env. Use `npm start` for a single run. Keep .env private.
4. Open http://127.0.0.1:5000/api/health and check for status ok. The server waits for MongoDB and the user, cart and order indexes before listening. A database outage after startup gives HTTP 503. Check PORT if the address is occupied.

## Catalogue setup

If you already seeded the real books in Phase 04, keep your existing .env and covers. No reseeding is required.

For your own artwork, use `npm run seed` instead of the demo command on the first import. Both commands skip existing seed keys. Switching commands later leaves previously imported images and stock intact. To compare artwork use a separate empty development database.

For a first import with your artwork, place a PNG for each seedKey in server/src/seed/covers, for example the-hobbit.png. The cover files are supplied separately by the developer. Alternatively set BOOK_COVERS_DIR to an absolute directory in server/.env. From server, print the expected filenames with this command.

```sh
node --input-type=module -e "import {books} from './src/seed/books.js'; console.log(books.map(b => b.seedKey + '.png').join('\n'))"
```

Check that MONGODB_URI targets ScholarNetDB. Run `npm run seed` from server to insert 20 published titles with sample inventory. The seeder checks all required files before insertion, skips existing keys and preserves stock. Sharp fits each image to 480 × 720 pixels. A temporary local upload server accepts one cover via Multer and streams it to GridFS. Books reference covers.files and covers.chunks through coverFileId.

## Search and pagination

GET /api/books is public. All parameters are optional and can be combined. Omit category or format to include all values.

| Parameter | Accepted values | Default |
| --- | --- | --- |
| q | Case-insensitive literal substring of title, author or description, up to 100 characters | Empty |
| category | Fiction, Non-Fiction, Academic, Comics | Any |
| format | Hardcover, Paperback, E-Book | Any |
| availability | all, available | all |
| page | Integer 1 to 1000000 | 1 |
| limit | Integer 1 to 50 | 10 |

GET /api/books?q=tolkien&category=Fiction&format=Hardcover&availability=available&page=1&limit=10 returns The Hobbit with the initial stock. Change Hardcover to Paperback to check the sold-out edition. Availability applies to the selected edition. Each matching title retains its full formats list so readers can compare editions.

The response contains success, items, page, limit, total and totalPages. The count is for all filtered titles. Titles sort alphabetically with ID as the tie-breaker. No matches return an empty array and zero pages. A page past the end returns an empty array with the original count. Reset page to 1 after changing filters in the client. Invalid, duplicated or unknown parameters return HTTP 400 with code INVALID_QUERY.

| Public GET path | Response |
| --- | --- |
| /api/books | paged results and filtered total |
| /api/books/:id | book with description and availableCopies for each format |
| /api/covers/:id | PNG image streamed from GridFS |

Open http://127.0.0.1:5000/api/books and copy an item's id into the detail route. Open the item's coverUrl on the same host to view the image. A missing format means the title has no such edition. Zero available copies means that edition is sold out.

## Try the API

Open server/auth.http in VS Code with the REST Client extension or copy the requests into Postman. Use the sample credentials only for disposable demo accounts. In Postman choose raw JSON for each POST and Bearer Token for the profile request. Paste only the token value into the Bearer Token field.

| Method and route | Input | Success |
| --- | --- | --- |
| POST /api/auth/register | name, email, password | 201 with user and token |
| POST /api/auth/login | email, password | 200 with user and token |
| GET /api/auth/me | Authorization header with Bearer followed by a space and the token | 200 with user |

Registration signs the reader in immediately. The public user contains id, name and email. Names are trimmed and limited to 100 characters. Email addresses are trimmed, lowercased and uniquely indexed. Passwords must have at least eight characters and fit in 72 UTF-8 bytes. Passwords are hashed with bcrypt at cost 12. Zod validates inputs before database access.

The server signs an HS256 JWT for one hour. The middleware checks signature, issuer, audience and expiry, then loads the account by its token subject. Later protected routes can use req.user.id. Client logout clears the token. Already issued tokens remain usable until expiry unless the user is deleted or the signing secret changes.

Expect 400 for invalid fields, 409 for a duplicate email, 401 for failed login or an invalid token, and 429 after 20 failed registration or login requests per IP in 15 minutes. The limiter is in memory for a single process.

## Rental cart

Keep both server and client updates when merging. Cart creation happens on first use.

All endpoints below take an Authorization header containing Bearer followed by the login token. For writes use JSON with Content-Type application/json. Read the new version from response.cart.version after every successful change. Substitute a catalogue item's id for BOOK_ID.

| Method | Path | JSON body |
| --- | --- | --- |
| GET | /api/cart | None |
| PUT | /api/cart/items/BOOK_ID/Hardcover | `{"version":0,"quantity":2}` |
| PUT | /api/cart/items/BOOK_ID/Hardcover | `{"version":1,"quantity":1}` |
| DELETE | /api/cart/items/BOOK_ID/Hardcover | `{"version":2}` |
| POST | /api/cart/merge | `{"mergeId":"f8c17c30-41bc-4eb3-8dbd-02f89a614ad5","items":[{"bookId":"BOOK_ID","format":"Hardcover","quantity":1}]}` |

PUT sets the final quantity. DELETE accepts the current version in its JSON body. Only positive whole quantities are valid. Each cart supports 100 distinct editions and at most 1,000,000 copies per line, subject to inventory on normal edits. A stale version or insufficient stock returns 409. Reload the cart before editing again. A missing book or edition returns 404. Missing or invalid tokens return 401.

Each successful response contains a cart with items, version, totalQuantity, unitFeeCents, totalFeeCents, currency and canCheckout. Fees are estimates of LKR 100 per copy. Stock is checked on reads and edits and remains unchanged until checkout. A merge retains excess quantities with an INSUFFICIENT_STOCK issue and canCheckout false. Adjust or remove affected lines. Retrying a merge uses the same UUID and payload. A new batch needs a new UUID. Merge receipts remain on the cart for its lifetime in this assessment.

### Browser integration

The standalone client/src/cart.mjs module uses same-origin /api requests. The React app uses it through the Vite proxy.

```js
import { createCartClient } from './cart.mjs';

const cartClient = createCartClient();
await cartClient.add(book.id, 'Hardcover', 1);
const session = await cartClient.authenticate('login', { email, password });
if (session.mergeError) {
  // Show a retry action. The authenticated session is still usable.
  console.warn(session.mergeError.message);
} else {
  const current = await cartClient.read();
  console.log(current.items);
}
```

Use authenticate('register', {name, email, password}) for signup. For existing authentication flows, call attach({token, user}) after login, registration or session restore. To retry a lost response, call attach again for the same account. The adapter keeps pending imports under an account-specific localStorage key until acknowledged. It holds authentication in memory. The React provider stores the token in sessionStorage and checks /api/auth/me on reload. Call logout() and clear the UI session on sign-out.

Use add(bookId, format, quantity) to increment, setQuantity(bookId, format, quantity, version) for an absolute quantity, and remove(bookId, format, version) to delete. Guests omit version. Guest data persists on this browser. Displaying fresh book information and checking stock require an API connection.

## Rental checkout and confirmation email

### Upgrade and run

Use MongoDB Atlas or a replica set. A standalone MongoDB instance cannot commit the multi-document transaction. Keep the existing MONGODB_URI and JWT_SECRET. In server run `npm ci` with development dependencies. Use the local preview for demos or configure an SMTP provider for delivery. Start a new checkout with a nonempty cart that has sufficient stock. No payment details are collected.

**Local SMTP preview.** The default host is 127.0.0.1 and port is 1025. Leave SMTP_USER and SMTP_PASS empty. Start `npm run mail:preview` in a separate server terminal before checkout, then run `npm run dev` in another server terminal. The preview prints a local .eml path for each accepted message. Open the file using a mail application. This preview never forwards messages. Use test data, remove the temporary files after review and stop the listener with Ctrl+C.

**Provider delivery.** Copy the SMTP settings from server/.env.example into your private server/.env and replace them with the provider values. Supply SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and a verified MAIL_FROM. Port 465 uses implicit TLS. Other remote ports require STARTTLS. Restart the API after changing the file. Keep secrets out of Git. Do not run the preview for provider delivery.

### Postman walkthrough

Use the same Bearer token for the cart and order endpoints.

1. GET /api/cart after adding at least one available edition. Read cart.version and confirm cart.canCheckout.
2. POST /api/orders with Content-Type application/json. Replace the example version with the one just reviewed. Generate one fresh UUID per checkout. Save the request before sending.

```json
{
  "cartVersion": 1,
  "checkoutKey": "6516ff08-8b4e-418d-9585-082f6b6f8c5c"
}
```

3. Expect HTTP 201 and an order with id, items, totalFeeCents, currency, orderDate, dueDate and emailStatus. Open GET /api/orders/ORDER_ID with the returned ID. Receipts are private. Other accounts receive HTTP 404.
4. Repeat the exact POST to verify HTTP 200 with the original order. The cart stays empty and a second email is not sent. Reusing the key for a different version returns 409. Always reuse the same key and version after a timeout.
5. Check GET /api/cart and the affected GET /api/books/BOOK_ID. Only the selected editions should have fewer available copies.

The client adapter exposes `checkout(cart.version)` and `getOrder(orderId)`. It keeps the key in sessionStorage until the request succeeds. After an ambiguous response retry the same version. Prevent repeated clicks in the UI. On a 409 refresh the cart and review it before starting another rental.

The API calculates LKR 100 per copy and a 14-day rental from server data. It saves the title and unit fee with each line. Dates are stored in UTC and formatted in Asia/Colombo for email. Empty carts, stale versions and shortages return 409. Invalid input returns 400. Anonymous requests return 401. Unsupported standalone MongoDB checkout returns 503.

The email includes plain text and HTML. Sent means SMTP accepted the message, including the local preview. If delivery fails, checkout remains successful and emailStatus is failed. Show the receipt and a warning. A process interruption or a failed status update can leave pending. There is no background retry worker. Never submit a new rental to resend a message.

## Tests

Run `npm test` from server for offline tests. The catalogue integration test generates temporary PNGs, so personal cover images are unnecessary for tests. Six groups need TEST_MONGODB_URI and are skipped by default. The checkout and full journey groups also skip standalone MongoDB instances. For the full suite use a dedicated Atlas test cluster or an initialised local replica set with permission to create and remove a temporary database. Each order, account, cart and catalogue integration test creates a random ScholarNetTest_ database and removes only that database after the run. Use a dedicated test instance and keep the main Atlas credentials separate.

PowerShell

```powershell
$env:TEST_MONGODB_URI = "mongodb://127.0.0.1:27017/ScholarNetTest?replicaSet=rs0"
npm test
```

macOS or Linux

```sh
TEST_MONGODB_URI=mongodb://127.0.0.1:27017/ScholarNetTest?replicaSet=rs0 npm test
```

## Assignment verification

| Requirement | How to check it |
| --- | --- |
| Accounts | Register, sign out and log back in. The auth tests verify bcrypt password storage and JWT checks. |
| Catalogue | Check 20 titles across all four categories. Open a detail page and load its GridFS cover. |
| Search | Search for Bilbo, filter to Fiction and Hardcover and select available copies. The Hobbit should match fresh stock. Switch to Paperback and expect no matches. Clear all filters to check both pages. |
| Cart | Add a guest item, refresh, register and check the merged cart. Change the quantity and sign back in to verify persistence. |
| Checkout | Rent two available copies for LKR 200. Confirm the cart clears, stock decreases by two and the due date is 14 days after checkout. |
| Email | Open the captured .eml file and compare the receipt ID, titles, formats, quantities, fees and dates with the order. |

The integrated journey in server/test/journey.test.js uses the same client cart adapter as React against Express over HTTP. It captures the email content in memory. The separate order tests exercise Nodemailer with a local SMTP listener, including delivery failure and transaction rollback.
