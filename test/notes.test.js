const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { handleNote, noteMessage, notesApiUrl, privateNoteReplies } = require('../src/notes');
const commands = require('../src/commands');

function interaction(action, values = {}) {
  return {
    options: {
      getSubcommand: () => action,
      getInteger: key => values[key] ?? null,
      getString: key => values[key] ?? null,
      getBoolean: key => values[key] ?? null
    },
    async deferReply(reply) { this.deferred = reply; },
    async editReply(reply) { this.response = reply; }
  };
}

test('registers both commands and validates privacy and local URL settings', () => {
  assert.deepEqual(commands.map(command => command.name), ['word', 'note']);
  assert.equal(privateNoteReplies(), false);
  assert.equal(privateNoteReplies('true'), true);
  assert.throws(() => privateNoteReplies('yes'), /true or false/);
  assert.throws(() => notesApiUrl('http://192.168.1.1:5000/api/notes'), /loopback/);
  assert.throws(() => notesApiUrl('http://127.0.0.1:5000/api/notes?x=1'), /loopback/);
});

test('note commands use the local API and respect privacy and deletion confirmation', async t => {
  const requests = [];
  const server = http.createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    requests.push({ method: req.method, url: req.url, body: body && JSON.parse(body) });
    res.setHeader('Content-Type', 'application/json');
    if (req.method === 'DELETE') {
      res.statusCode = req.url.endsWith('/42') ? 204 : 404;
      res.end(); return;
    }
    if (req.url.includes('?')) {
      res.end(JSON.stringify({ data: [{ id: 42, title: 'Example' }], total: 1 })); return;
    }
    if (req.url.endsWith('/99')) { res.statusCode = 404; res.end('{}'); return; }
    if (req.method === 'POST' && JSON.parse(body).title === 'Long') {
      res.end(JSON.stringify({ id: 43, title: 'Long', content: 'x'.repeat(2500), sourceFull: 'Reference' })); return;
    }
    res.end(JSON.stringify({ id: 42, title: 'Example', content: 'Body', sourceShort: 'Source', sourceFull: 'Full source', createdAt: '2026-11-26T12:00:00.000Z' }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}/api/notes`;

  let command = interaction('create', { title: 'Example', content: 'Body', source_short: 'Source' });
  await handleNote(command, false, base);
  assert.deepEqual(command.deferred, { ephemeral: false });
  assert.deepEqual(requests.at(-1).body, { title: 'Example', content: 'Body', sourceShort: 'Source' });
  assert.match(command.response.content, /Created note #42/);
  assert.match(command.response.content, /Title: Example\n\nBody/);
  assert.match(command.response.content, /Source \(short\): Source/);
  assert.match(command.response.content, /Source: Full source/);
  assert.match(command.response.content, /Created: 2026-11-26T12:00:00.000Z/);
  assert.deepEqual(command.response.allowedMentions, { parse: [] });
  command = interaction('create', { title: 'Long', content: 'x'.repeat(2500), source_full: 'Reference' });
  await handleNote(command, true, base);
  assert.equal(command.deferred.ephemeral, true);
  assert.match(command.response.content, /Created note #43/);
  assert.match(command.response.files[0].attachment.toString(), /x{2500}[\s\S]*Source: Reference/);
  command = interaction('find', { query: 'hello world' });
  await handleNote(command, true, base);
  assert.equal(command.deferred.ephemeral, true);
  assert.match(requests.at(-1).url, /q=hello\+world/);
  assert.match(command.response.content, /#42: Example/);
  command = interaction('view', { id: 42 });
  await handleNote(command, true, base);
  assert.match(command.response.content, /Source \(short\): Source/);
  command = interaction('update', { id: 42, content: 'Updated' });
  await handleNote(command, true, base);
  assert.deepEqual(requests.at(-1).body, { content: 'Updated' });
  assert.equal(requests.at(-1).method, 'PUT');
  assert.match(command.response.content, /Updated note #42/);
  assert.match(command.response.content, /Title: Example\n\nBody/);
  assert.match(command.response.content, /Source: Full source/);
  command = interaction('update', { id: 42 });
  const before = requests.length;
  await handleNote(command, true, base);
  assert.equal(requests.length, before);
  assert.match(command.response.content, /at least one field/);
  command = interaction('delete', { id: 42, confirm: false });
  await handleNote(command, true, base);
  assert.equal(requests.length, before);
  assert.match(command.response.content, /cancelled/);
  command = interaction('delete', { id: 42, confirm: true });
  await handleNote(command, true, base);
  assert.match(command.response.content, /Deleted note #42/);
  command = interaction('delete', { id: 99, confirm: true });
  await handleNote(command, true, base);
  assert.equal(command.response.content, 'Note not found.');
});

test('long notes are returned in full as an attachment', () => {
  const message = noteMessage({ id: 7, title: 'Long', content: 'x'.repeat(2500), sourceFull: 'Reference' }, 'Created');
  assert.match(message.content, /Created note #7/);
  assert.match(message.files[0].attachment.toString(), /x{2500}/);
  assert.match(message.files[0].attachment.toString(), /Source: Reference/);
});
