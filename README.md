# ScholarNet · Phase 04

This checkpoint includes authentication, public catalogue routes and GridFS cover storage. Search, pagination, cart API, checkout, mail and React screens are planned in DESIGN.md. The client folder is a placeholder. There is no root npm package.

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

## Catalogue setup and upgrade from Phase 03

Keep your server/.env, including JWT_SECRET. No new variables are required. Merge the updated files, then run these commands from server.

```sh
npm ci
npm run seed
npm run dev
```

If your package.json contains custom changes, retain them, install `npm install multer@2 sharp@0.35.6` and add `"seed": "node --env-file-if-exists=.env src/seed/run.js"` to scripts. npm updates the lock file. Include the catalogue import and mount from src/app.js before the 404 handler.

The seed command reads the configured MONGODB_URI. Check that it targets ScholarNetDB first. It inserts 20 fictional demo titles with original covers. Existing seed keys are skipped, preserving inventory and avoiding duplicate uploads. It will not refresh changed titles or repair a manually deleted image for an existing record.

Sharp generates PNGs locally. A temporary Express server on a random loopback port accepts multipart uploads using a one-time process secret. Multer limits each request to a single cover of at most 2 MiB. Sharp verifies and re-encodes the image. The GridFS bucket stores files in covers.files and covers.chunks. The books collection references each cover by coverFileId. The temporary server stops when seeding ends.

| Public GET path | Response |
| --- | --- |
| /api/books | items and total, ordered by title then ID |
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

Run `npm test` from server for offline tests. Three groups need TEST_MONGODB_URI and are skipped by default. For the full suite use a local test instance with permission to create and remove a temporary database. Each account and catalogue integration test creates a random ScholarNetTest_ database and removes only that database after the run. Use a dedicated test instance and keep the main Atlas credentials separate.

PowerShell

```powershell
$env:TEST_MONGODB_URI = "mongodb://127.0.0.1:27017/ScholarNetTest"
npm test
```

macOS or Linux

```sh
TEST_MONGODB_URI=mongodb://127.0.0.1:27017/ScholarNetTest npm test
```
