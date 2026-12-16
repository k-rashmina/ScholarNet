import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { books } from './books.js';
import { renderCover } from './renderCover.js';
import { seedBooks } from './seed.js';

// A self-contained first run for reviewers without the local cover collection.
export async function seedDemo() {
  const directory = await mkdtemp(join(tmpdir(), 'scholarnet-demo-'));
  try {
    for (const [index, book] of books.entries()) {
      await writeFile(join(directory, book.seedKey + '.png'), await renderCover(book, index));
    }
    return await seedBooks(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
