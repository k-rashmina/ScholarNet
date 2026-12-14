# Centrion library rental project · Phase 2

The working API currently exposes GET /api/health. Phase 1 rental functions and tests are included. See [DESIGN.md](DESIGN.md) for the planned application. Authentication, catalogue, persistence of rentals, SMTP and React are future stages.

## Start locally

Install Node.js 24 with npm. Extract the archive, open the centrion folder in your editor and run the following from the folder containing package-lock.json.

1. Run `npm ci` to install the locked dependencies for the server workspace.
2. Create the private config file. In PowerShell run `Copy-Item server/.env.example server/.env`. On macOS or Linux run `cp server/.env.example server/.env`. Skip this copy if you already have a private config.
3. Choose a database below and save server/.env. Never commit this file.
4. Run `npm run dev` for automatic restarts or `npm start` for a single run. Restart after changing the environment file.
5. Open http://127.0.0.1:5000/api/health in a browser. Stop the server with Ctrl+C.

### Database options

- Local MongoDB Community Server must be running on port 27017 for the sample URI. No collections or seeds are necessary. A standalone server is enough for Phase 2. Later checkout transactions will require a replica set or Atlas.
- MongoDB Atlas requires a running cluster. Create a database user with read/write access to centrion_library, allow your current IP in Network Access and copy the Node.js driver connection string. In server/.env replace MONGODB_URI with that URI, supply the database credentials and set the database name before the question mark. Percent-encode special characters in credentials. Keep the cluster options provided by Atlas. The example below is a template only.

```dotenv
PORT=5000
MONGODB_URI=mongodb+srv://USERNAME:PASSWORD@CLUSTER_HOST/centrion_library?retryWrites=true&w=majority
```

### Check the connection

The API binds to loopback only. Startup waits for MongoDB. If it exits, check the URI, database user, network access and whether MongoDB is running. Change PORT if 5000 is occupied.

| Condition | HTTP | Response |
| --- | --- | --- |
| Ping succeeds | 200 | `{"status":"ok","database":"connected"}` |
| Database becomes unavailable after startup | 503 | `{"status":"unavailable","database":"disconnected"}` |

### Tests

Run `npm test` from the root. Eleven tests run without MongoDB. One live ping test is skipped unless TEST_MONGODB_URI is set in the terminal. Use a separate test database. The test runner deliberately does not load server/.env.

PowerShell with a running local MongoDB instance

```powershell
$env:TEST_MONGODB_URI = "mongodb://127.0.0.1:27017/centrion_test"
npm test
```

macOS or Linux

```sh
TEST_MONGODB_URI=mongodb://127.0.0.1:27017/centrion_test npm test
```

### Code walkthrough

- server/src/server.js validates settings, opens MongoDB, starts HTTP and handles shutdown.
- server/src/config/env.js reads and checks environment variables. Node loads .env through the npm scripts.
- server/src/config/database.js handles Mongoose connections and ping.
- server/src/app.js creates the Express app. Injecting a database check lets tests simulate failures without stopping MongoDB.
- server/src/rental.js contains the Phase 1 cart and pricing logic.
- server/test contains HTTP, configuration and rental tests.

Express handles HTTP requests. Mongoose manages the database connection. Native Node watch mode and environment file support keep development dependencies small.
