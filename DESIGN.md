# ScholarNet · Library & Book Rental Management System

## Scope and user journey

A guest can search the catalogue, combine filters, inspect a title, select a format and edit a cart. Checkout prompts the guest to register or sign in and then returns them to the cart for review. A member can restore their saved cart on another device, confirm a mock rental and see an order confirmation. The member also receives an email.

The assignment prioritises backend behaviour. Build one React app (Vite, React Router, Context for session and cart) and one Node.js API (Express, Mongoose). Use JavaScript ES modules. Proxy /api during development. Keep HTTP validation in routes, business rules in services and persistence in models. Use a separate seed command. No admin dashboard, real payment, returns, late fees or deployment are requested.

## Proposed decisions

- Charge LKR 100 per copy across all formats. Store integer cents. Calculate a due date 14 days after checkout in UTC and display dates in Asia/Colombo. These are configurable business choices.
- Each title has one cover and one or more distinct formats. Even E-Books have a finite licence count. A cart does not reserve copies.
- Allow the same title in different formats. For the same title and format, add quantities. If the combined cart exceeds stock, show the requested and available quantities and let the reader reduce or remove lines. Never discard a guest item silently.
- Only authenticated users can check out. On logout clear the in-memory member cart. Never copy it to guest storage.

## MongoDB model

| Collection | Fields and constraints |
| --- | --- |
| users | _id, name, email (trimmed, lower-case, unique index), passwordHash (bcrypt, excluded from responses), createdAt |
| books | _id, seedKey (unique), title, author, description, category, coverFileId, formats [{format, availableCopies}]. Validate a non-empty array, unique formats and non-negative integer counts. |
| covers.files and covers.chunks | GridFS bucket named covers. Reference the file ObjectId from books. |
| carts | _id, userId (unique), items [{bookId, format, quantity}], version, merges [{mergeId, digest}], updatedAt. One cart per member. |
| orders | _id, userId, checkoutKey, items [{bookId, title, format, quantity, unitFeeCents}], totalFeeCents, currency, orderDate, dueDate, emailStatus. Unique index on (userId, checkoutKey). |

Use Fiction, Non-Fiction, Academic and Comics. Formats are Hardcover, Paperback and E-Book. Snapshot the title and price on each order so future catalogue changes cannot change a receipt. Keep cover bytes out of list responses.

## Screens and API contract

All paths below start with /api. A member route takes identity only from a verified JWT. Return errors as JSON with a code, message and optional field details.

| React screen | Method and path | Access and behaviour |
| --- | --- | --- |
| Register and login | POST /auth/register, POST /auth/login | Validate name on registration, email and password. Hash with bcrypt. Return a short-lived signed JWT and safe user fields. |
| Session | GET /auth/me | Member. Restore profile from a bearer token held in sessionStorage. Remove it on logout or expiry. |
| Catalogue / | GET /books?q=sea&category=Fiction&format=Paperback&availability=available&page=1&limit=10 | Public. Return items, page, limit, total and totalPages. |
| Details /books/:id | GET /books/:id, GET /covers/:fileId | Public. Show stock per format. Stream the cover with its content type. |
| Seed command only | POST /internal/covers | Enable only during seeding with an automatically generated private seed token. Multer accepts one bounded image and writes to GridFS. Return file ID. |
| Cart /cart | GET /cart, PUT /cart/items/:bookId/:format, DELETE /cart/items/:bookId/:format | Member. PUT sets an absolute positive quantity. Send version in the JSON body of PUT and DELETE to prevent stale edits. Guests use localStorage. |
| After authentication | POST /cart/merge | Member. Send guest items and a stable merge ID. Validate against catalogue, write the merged items and receipt together, then clear pending browser storage on acknowledgement. |
| Checkout /checkout | POST /orders | Member. Accept a checkout key and reviewed cart version. Compute fees from the saved cart. Return the order. |
| Confirmation /orders/:id | GET /orders/:id | Member. Query by both order ID and authenticated user ID. Display summary and email status. |

### Catalogue

Seed at least 20 distinct titles from a JavaScript object array. Include a novel, biography, textbook, comic and self-help book. Include multiple formats and sold-out examples. Read local PNGs named after each seedKey, resize with Sharp and submit them as multipart form data through Multer, validate image type and size, then stream to GridFS. Reuse existing seed keys and covers on reruns. Never reset live stock on an ordinary reseed.

Trim and escape the search string for literal case-insensitive matching. OR across title, author and description, then AND with category and format filters. Use one MongoDB $elemMatch on formats for both format and positive stock. A sold-out paperback must not match an available-paperback query just because a hardcover is available. Omit the stock condition for all. Use the same query for count and results, sort by title and _id, default to page 1 and limit 10, reject limits above 50. Reset page on filter changes.

### Checkout transaction

1. Use MongoDB Atlas or a local replica set for transactions. Check for an existing order with the same member and checkout key before reading the cart. Return it on retry.
2. Read the cart in the session. Reject an empty or changed cart. Load the referenced titles and calculate the order using server data. Reject unknown formats and invalid quantities.
3. For each line sequentially, conditionally decrement the matching format only if availableCopies is at least the requested quantity. Check the update result. If any update fails, abort everything and return 409 with the affected item.
4. Insert the order with pending email status. Clear the cart using its reviewed version and increment the version. Commit together. Resolve a duplicate checkout key by retrieving the existing order.
5. After commit, send Nodemailer mail to the member through configured SMTP. Include order ID, titles, formats, quantities, total and currency, rental date and due date. Mark sent or failed. On mail failure keep the order successful and show a delivery warning. Never retry checkout to resend email.

## Implementation and verification

| Stage | Demonstration |
| --- | --- |
| 1. Domain rules | Run npm test. Verify format-aware merge, invalid input, fees, dates and stock checks. |
| 2. Express and MongoDB | Add configuration, database connection, models, register, login and JWT middleware. Confirm duplicate email rejection and anonymous 401. |
| 3. Catalogue | Seed twice. Verify 20+ unique titles, GridFS image responses, combined filters, no results and page two. |
| 4. Cart | Test guest refresh, login merge, merge retry, member persistence, account isolation, edits and removal. |
| 5. Orders and email | Race two members for the last copy. Verify one success, rollback on a later unavailable line, safe retries, private receipts and SMTP success and failure. |
| 6. React and handover | Run the full guest-to-receipt journey. Check loading, empty and error states. Verify setup from a fresh clone. |

Planned configuration in .env.example includes MONGODB_URI, JWT_SECRET, PORT, SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and MAIL_FROM. Keep credentials out of Git. Document the seed command, development commands, test mailbox and troubleshooting in the final README. Submit source, README and configuration instructions by 16 December 2026 at 11:59 pm Sri Lanka time.
