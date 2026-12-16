# ScholarNet

ScholarNet is a MERN book rental application. Browse 20 titles, filter by edition and availability, then rent copies for **LKR 100 each for 14 days**. Guests can start a cart before registering. Checkout records a rental and sends an email confirmation. No payment details are collected.

## Run locally

Use Node.js 24 with npm and a MongoDB Atlas database or a MongoDB replica set. Checkout uses multi-document transactions. A standalone MongoDB server can serve the catalogue but cannot complete checkout. Atlas users do not need to install MongoDB locally.

The React client and Express API have separate lockfiles. Run the following commands from the repository root.

### 1. Install and configure the server

```sh
cd server
npm ci
node -p "require('node:crypto').randomBytes(32).toString('hex')"
```

For a new installation, copy `.env.example` to `.env` in this folder using `Copy-Item .env.example .env` in PowerShell or `cp .env.example .env` on macOS or Linux. Keep existing settings when upgrading.

- Set `JWT_SECRET` to the random value printed above. Keep it private and distinct from the database password.
- Set `MONGODB_URI` to your database connection string. For Atlas use the driver URI with `/ScholarNetDB` before the query string. Preserve the connection options, URL-encode special characters in credentials, grant the database user read/write access and allow your current IP. For a local replica set use a URI such as `mongodb://127.0.0.1:27017/ScholarNetDB?replicaSet=rs0`.
- Keep the sample SMTP settings for local testing. No external email account is needed. Restart the API after changing the file.

### 2. Populate a fresh database

In the same server terminal run the following command once.

```sh
npm run seed:demo
```

Expect 20 inserted titles on an empty database. This creates original placeholder covers from the book data. Temporary PNGs pass through Multer into GridFS and are removed from disk after import. The images persist in MongoDB.

**Already populated?** Skip this step. Both seed commands skip existing seed keys and preserve stock and artwork. To use your own covers on a first import, see [Local artwork](#local-artwork) before seeding.

### 3. Start the application

Keep three terminals open. Each row starts from the repository root.

| Terminal | Folder | Command |
| --- | --- | --- |
| API | `cd server` | `npm run dev` |
| Local email preview | `cd server` | `npm run mail:preview` |
| React | `cd client` | `npm ci` once, then `npm run dev` |

Check [API health](http://127.0.0.1:5000/api/health) for `status: ok` and open [ScholarNet](http://localhost:5173). Use the URL printed by Vite if port 5173 is busy. The local SMTP listener saves each message as an `.eml` file and prints the path. Open it in a mail client to inspect the receipt. Use test data and delete preview files after review.

## Try a rental

1. Search for **Bilbo** and choose Fiction, Hardcover and Available only. The Hobbit matches by description. Switching to Paperback should yield no matches on fresh inventory.
2. Select Hardcover again, open The Hobbit and add two copies. Refresh the cart to see guest persistence.
3. Choose **Sign in to checkout** and create an account with a name, a test email and a password of at least eight characters and at most 72 UTF-8 bytes. The guest items merge into the member cart.
4. Review the LKR 200 total and confirm. The receipt shows the order ID, rental date, due date and email status. Compare it with the captured email.
5. Revisit the book. Hardcover stock should have fallen from four to two. Sign out and revisit the receipt URL to check the login prompt.

Checkout changes inventory. Use a test database for repeated demonstrations.

## Configuration

| Server setting | Purpose |
| --- | --- |
| `MONGODB_URI`, `JWT_SECRET` | Required. The signing secret must contain at least 32 characters. |
| `PORT` | Express listens on 127.0.0.1, port 5000 by default. |
| `BOOK_COVERS_DIR` | Optional absolute path for local artwork. |
| `SMTP_HOST`, `SMTP_PORT` | Local preview defaults to 127.0.0.1 and 1025. |
| `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | For external delivery, supply provider credentials and a verified sender. Port 465 uses implicit TLS. Other remote ports require STARTTLS. Skip the preview process when using a provider. |

Vite proxies `/api` during development and preview. For a different backend port, set the shell variable before launching Vite, for example `$env:API_TARGET="http://127.0.0.1:5001"` in PowerShell. Keep secrets on the server. The client uses the WebAssembly build of Rollup for compatibility with Windows environments that restrict native modules.

### Local artwork

For a new catalogue, create `server/src/seed/covers` or set `BOOK_COVERS_DIR`. Use one PNG per seed key, such as `the-hobbit.png`. From `server`, list expected filenames and then import your artwork with these commands.

```sh
node --input-type=module -e "import {books} from './src/seed/books.js'; console.log(books.map(b => b.seedKey + '.png').join('\n'))"
npm run seed
```

Sharp fits each image into 480 × 720 pixels. The importer checks all pending images before uploading. Local PNGs are excluded from this repository.

## Verification

From `client`, run `npm run build` then `npm run preview` to serve the compiled app with the API running. From `server`, run `npm test` for the Node test suite. Six database-dependent groups skip when `TEST_MONGODB_URI` is absent.

For the full suite, use a dedicated test replica set or test Atlas project. Tests create and drop temporary databases with random `ScholarNetTest_` names. The test user needs permission to do both. Never point the suite at a production environment. Set the variable in the shell because the test command does not load .env.

**PowerShell**

```powershell
$env:TEST_MONGODB_URI = "mongodb://127.0.0.1:27017/ScholarNetTest?replicaSet=rs0"
npm test
```

**macOS or Linux**

```sh
TEST_MONGODB_URI='mongodb://127.0.0.1:27017/ScholarNetTest?replicaSet=rs0' npm test
```

The journey test exercises the browser cart adapter over HTTP. Order tests cover competing readers, retries, transaction rollback and SMTP rejection. [Sample API requests](server/auth.http) are available for manual authentication checks.

## Architecture and limits

- [Design and API contract](DESIGN.md) covers data models, routes and stock consistency.
- React Router handles navigation. React Context coordinates the session and cart. The one-hour JWT lives in session storage. Signing out clears the browser session. Issued tokens remain valid until expiry unless the user is removed or the signing key changes.
- Cart items do not reserve inventory. Checkout calculates fees on the server, updates stock, creates the order and clears the cart in one transaction.
- Nodemailer runs after commit. SMTP acceptance does not guarantee inbox delivery. A failed email leaves the rental intact. There is no background email retry worker. Save the order ID if delivery fails.
- This demo covers borrowing only. Returns, overdue fees and payment processing are outside its scope.
