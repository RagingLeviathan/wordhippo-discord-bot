const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { EmbedBuilder, MessageFlags } = require('discord.js');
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
      res.end(JSON.stringify({ id: 43, title: 'Long', content: 'x'.repeat(5000), sourceFull: 'Reference' })); return;
    }
    res.end(JSON.stringify({ id: 42, title: 'Example', content: 'Body', sourceShort: 'Source', sourceFull: 'Full source', createdAt: '2026-11-26T12:00:00.000Z' }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}/api/notes`;

  let command = interaction('create', { title: 'Example', content: 'Body', source_short: 'Source' });
  await handleNote(command, false, base);
  assert.deepEqual(command.deferred, {});
  assert.deepEqual(requests.at(-1).body, { title: 'Example', content: 'Body', sourceShort: 'Source' });
  const created = command.response.embeds[0];
  assert.equal(created.author.name, 'Created note #42.');
  assert.equal(created.title, 'Example');
  assert.equal(created.description, 'Body');
  assert.deepEqual(created.fields, [{ name: 'Short source', value: 'Source' }, { name: 'Source', value: 'Full source' }]);
  assert.equal(created.timestamp, '2026-11-26T12:00:00.000Z');
  assert.doesNotThrow(() => new EmbedBuilder(created).toJSON());
  assert.deepEqual(command.response.allowedMentions, { parse: [] });
  command = interaction('create', { title: 'Long', content: 'x'.repeat(4000), source_full: 'Reference' });
  await handleNote(command, true, base);
  assert.equal(command.deferred.flags, MessageFlags.Ephemeral);
  assert.match(command.response.content, /Created note #43/);
  assert.match(command.response.files[0].attachment.toString(), /x{5000}[\s\S]*Source: Reference/);
  command = interaction('find', { query: 'hello world' });
  await handleNote(command, true, base);
  assert.equal(command.deferred.flags, MessageFlags.Ephemeral);
  assert.match(requests.at(-1).url, /q=hello\+world/);
  assert.match(command.response.content, /#42: Example/);
  command = interaction('view', { id: 42 });
  await handleNote(command, true, base);
  assert.equal(command.response.embeds[0].author.name, 'Note #42');
  assert.equal(command.response.embeds[0].fields[0].value, 'Source');
  command = interaction('update', { id: 42, content: 'Updated' });
  await handleNote(command, true, base);
  assert.deepEqual(requests.at(-1).body, { content: 'Updated' });
  assert.equal(requests.at(-1).method, 'PUT');
  assert.equal(command.response.embeds[0].author.name, 'Updated note #42.');
  assert.equal(command.response.embeds[0].title, 'Example');
  assert.equal(command.response.embeds[0].description, 'Body');
  assert.equal(command.response.embeds[0].fields[1].value, 'Full source');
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

test('formats literal note content and handles missing or invalid timestamps', () => {
  const message = noteMessage({ id: 7, title: 'A *title*', content: 'Line 1\n**Line 2**', sourceFull: 'A _source_', createdAt: 'not a date' });
  const embed = message.embeds[0];
  assert.equal(embed.title, 'A \\*title\\*');
  assert.equal(embed.description, 'Line 1\n\\*\\*Line 2\\*\\*');
  assert.deepEqual(embed.fields, [{ name: 'Source', value: 'A \\_source\\_' }, { name: 'Created', value: 'not a date' }]);
  assert.equal(embed.timestamp, undefined);
  assert.doesNotThrow(() => new EmbedBuilder(embed).toJSON());
  assert.equal(noteMessage({ id: 8, title: 'Title', content: 'Body' }).embeds[0].timestamp, undefined);
});

test('displays source tag origins returned with a note', () => {
  const note = { id: 7, title: 'Title', content: 'Body', takenFromCopybook: true, takenFromBook: true };
  assert.deepEqual(noteMessage(note).embeds[0].fields, [{ name: 'Taken from', value: 'Taken from copybook\nTaken from book directly' }]);
  const attachment = noteMessage({ ...note, content: 'x'.repeat(4097) }).files[0].attachment.toString();
  assert.match(attachment, /Taken from copybook, Taken from book directly/);
});

test('returns complete details as an attachment when embed limits are exceeded', () => {
  for (const note of [
    { id: 7, title: 'Long', content: 'x'.repeat(4097), sourceFull: 'Reference' },
    { id: 8, title: 'Long source', content: 'Body', sourceFull: 's'.repeat(1025) },
    { id: 9, title: 'Escaped', content: '*a'.repeat(1400) },
    { id: 10, title: 'Aggregate', content: 'x'.repeat(4096), sourceShort: 's'.repeat(1024), sourceFull: 'f'.repeat(1024) }
  ]) {
    const message = noteMessage(note, 'Created');
    assert.match(message.content, /Full details are attached/);
    const attachment = message.files[0].attachment.toString();
    assert.ok(attachment.includes(note.title));
    assert.ok(attachment.includes(note.content));
    if (note.sourceFull) assert.ok(attachment.includes(note.sourceFull));
  }
});

test('logs a server error reference without exposing backend error details', async t => {
  const reference = '91e272dd-15ea-4921-b909-d4c2b9bc6876';
  const server = http.createServer((_req, res) => {
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ errorId: reference, error: 'private database details' }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const originalError = console.error;
  const logs = [];
  console.error = (...args) => logs.push(args.map(String).join(' '));
  t.after(() => { console.error = originalError; server.close(); });
  const command = interaction('create', { title: 'Test', content: 'Test' });
  await handleNote(command, true, `http://127.0.0.1:${server.address().port}/api/notes`);
  assert.match(logs.join('\n'), new RegExp(reference));
  assert.match(logs.join('\n'), /HTTP 500/);
  assert.doesNotMatch(logs.join('\n'), /private database details/);
  assert.match(command.response.content, /failed/i);
});
