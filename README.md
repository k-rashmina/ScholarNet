# ScholarNet · Phase 05

This checkpoint includes authentication, catalogue search, combined filters, pagination and GridFS cover storage. The cart API, checkout, mail and React screens are planned in DESIGN.md. The client folder is a placeholder. There is no root npm package.

## Setup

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
4. Open http://127.0.0.1:5000/api/health and check for status ok. The server waits for MongoDB and the users email index before listening. A database outage after startup gives HTTP 503. Check PORT if the address is occupied.

## Catalogue setup

If you already seeded the real books in Phase 04, keep your existing .env and covers. Restart the server after merging Phase 05. No database migration or dependency change is needed.

For a first import, place a PNG for each seedKey in server/src/seed/covers, for example the-hobbit.png. The cover files are supplied separately by the developer. Alternatively set BOOK_COVERS_DIR to an absolute directory in server/.env. From server, print the expected filenames with this command.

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

The server signs an HS256 JWT for one hour. The middleware checks signature, issuer, audience and expiry, then loads the account by its token subject. Later protected routes can use req.user.id. Client logout will clear the token. Already issued tokens remain usable until expiry unless the user is deleted or the signing secret changes.

Expect 400 for invalid fields, 409 for a duplicate email, 401 for failed login or an invalid token, and 429 after 20 failed registration or login requests per IP in 15 minutes. The limiter is in memory for a single process.

## Tests

Run `npm test` from server for offline tests. The catalogue integration test generates temporary PNGs, so personal cover images are unnecessary for tests. Three groups need TEST_MONGODB_URI and are skipped by default. For the full suite use a local test instance with permission to create and remove a temporary database. Each account and catalogue integration test creates a random ScholarNetTest_ database and removes only that database after the run. Use a dedicated test instance and keep the main Atlas credentials separate.

PowerShell

```powershell
$env:TEST_MONGODB_URI = "mongodb://127.0.0.1:27017/ScholarNetTest"
npm test
```

macOS or Linux

```sh
TEST_MONGODB_URI=mongodb://127.0.0.1:27017/ScholarNetTest npm test
```
