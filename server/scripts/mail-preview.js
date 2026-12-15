// Development only. Nothing is forwarded to an external mailbox.
import { SMTPServer } from 'smtp-server';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

const folder = await mkdtemp(join(tmpdir(), 'scholarnet-mail-'));
const server = new SMTPServer({
  disabledCommands: ['AUTH', 'STARTTLS'], size: 1024 * 1024,
  onData(stream, _session, done) {
    const chunks = [];
    stream.on('data', chunk => { if (!stream.sizeExceeded) chunks.push(chunk); });
    stream.on('error', done);
    stream.on('end', () => {
      if (stream.sizeExceeded) return done(new Error('Message too large'));
      const path = join(folder, randomUUID() + '.eml');
      writeFile(path, Buffer.concat(chunks), { mode: 0o600 }).then(() => {
        console.log('Open the captured message at ' + path);
        done();
      }, done);
    });
  }
});
server.listen(1025, '127.0.0.1', () => console.log('ScholarNet local SMTP preview on 127.0.0.1:1025'));
