import { seedDemo } from './demo.js';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { readConfig } from '../config/env.js';
import { seedBooks } from './seed.js';

try {
  const { mongoUri } = readConfig();
  await connectDatabase(mongoUri);
  const { inserted, skipped } = process.argv.includes('--demo') ? await seedDemo() : await seedBooks();
  console.log('ScholarNet catalogue | Inserted ' + inserted + ' | Skipped ' + skipped);
} catch (error) {
  const message = error.message.startsWith('Cover upload failed') || error.message.startsWith('Set ')
    ? error.message : error.name + '. Check database access and the server configuration.';
  console.error('Seed failed. ' + message);
  process.exitCode = 1;
} finally {
  await disconnectDatabase();
}
