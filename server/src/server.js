import { Order } from './models/order.js';
import { Cart } from './models/cart.js';
import { User } from './models/user.js';
import { once } from 'node:events';
import { createApp } from './app.js';
import { readConfig } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';

async function start() {
  const { port, mongoUri, jwtSecret } = readConfig();
  try {
    await connectDatabase(mongoUri);
    await Promise.all([User.init(), Cart.init(), Order.init()]);
  } catch {
    throw new Error('MongoDB connection failed. Check server/.env, database access and network settings.');
  }

  const server = createApp({ jwtSecret }).listen(port, '127.0.0.1');
  try {
    await once(server, 'listening');
  } catch {
    throw new Error('Cannot listen on port ' + port + '. Check PORT in server/.env.');
  }
  console.log('API ready at http://127.0.0.1:' + port + '/api/health');

  function shutdown() {
    server.close(async () => {
      await disconnectDatabase();
      console.log('API and database connection closed.');
    });
  }
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

start().catch(async error => {
  console.error(error.message);
  await disconnectDatabase();
  process.exitCode = 1;
});
