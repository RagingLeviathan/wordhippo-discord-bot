const { escapeMarkdown } = require('discord.js');

function privateNoteReplies(value) {
  if (!value || value.toLowerCase() === 'false') return false;
  if (value.toLowerCase() === 'true') return true;
  throw new Error('NOTES_REPLIES_PRIVATE must be true or false.');
}

function notesApiUrl(value = 'http://127.0.0.1:5000/api/notes') {
  const url = new URL(value);
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
      url.username || url.password || url.search || url.hash) {
    throw new Error('NOTES_API_URL must be an HTTP loopback URL without credentials, query, or fragment.');
  }
  return url.href.replace(/\/+$/, '');
}

async function requestNotes(base, path = '', options = {}) {
  const response = await fetch(`${base}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(10000)
  });
  if (response.status === 404) throw new Error('Note not found.');
  if (!response.ok) {
    let reference = '';
    if (response.status >= 500 && response.headers.get('content-type')?.includes('application/json')) {
      try {
        const body = await response.json();
        if (typeof body.errorId === 'string' && /^[a-f0-9-]{36}$/i.test(body.errorId)) reference = ` Reference: ${body.errorId}.`;
      } catch (error) {
        console.warn('Notes API returned an unreadable error response.');
      }
    }
    throw new Error(`Notes API returned HTTP ${response.status}.${reference}`);
  }
  return response.status === 204 ? null : response.json();
}

function noteMessage(note, action) {
  const heading = action ? `${action} note #${note.id}.` : `Note #${note.id}`;
  const origins = [
    note.takenFromCopybook && 'Taken from copybook',
    note.takenFromBook && 'Taken from book directly'
  ].filter(Boolean);
  const text = `${heading}\nTitle: ${note.title}\n\n${note.content}` +
    (note.sourceShort ? `\n\nSource (short): ${note.sourceShort}` : '') +
    (note.sourceFull ? `\nSource: ${note.sourceFull}` : '') +
    (origins.length ? `\nTaken from: ${origins.join(', ')}` : '') +
    (note.createdAt ? `\n\nCreated: ${note.createdAt}` : '');
  const embed = {
    color: 0x8b5cf6,
    author: { name: heading },
    title: escapeMarkdown(String(note.title)),
    description: escapeMarkdown(String(note.content)),
    fields: []
  };
  if (note.sourceShort) embed.fields.push({ name: 'Short source', value: escapeMarkdown(String(note.sourceShort)) });
  if (note.sourceFull) embed.fields.push({ name: 'Source', value: escapeMarkdown(String(note.sourceFull)) });
  if (origins.length) embed.fields.push({ name: 'Taken from', value: origins.join('\n') });
  if (note.createdAt) {
    const date = new Date(note.createdAt);
    if (Number.isFinite(date.getTime())) {
      embed.timestamp = date.toISOString();
      embed.footer = { text: 'Created' };
    } else {
      embed.fields.push({ name: 'Created', value: escapeMarkdown(String(note.createdAt)) });
    }
  }
  const total = heading.length + embed.title.length + embed.description.length +
    embed.fields.reduce((sum, field) => sum + field.name.length + field.value.length, 0) +
    (embed.footer ? embed.footer.text.length : 0);
  if (heading.length <= 256 && embed.title.length <= 256 && embed.description.length <= 4096 &&
      embed.fields.every(field => field.value.length <= 1024) && total <= 6000) {
    return { embeds: [embed] };
  }
  return { content: `${heading} Full details are attached.`, files: [{ attachment: Buffer.from(text, 'utf8'), name: `note-${note.id}.txt` }] };
}

const { MessageFlags } = require('discord.js');

async function handleNote(interaction, ephemeral, baseUrl = process.env.NOTES_API_URL) {
  await interaction.deferReply(ephemeral ? { flags: MessageFlags.Ephemeral } : {});
  let action = 'unknown';
  try {
    const base = notesApiUrl(baseUrl);
    const options = interaction.options;
    action = options.getSubcommand();
    const id = action === 'view' || action === 'update' || action === 'delete' ? options.getInteger('id', true) : null;
    let reply;
    if (action === 'find') {
      const query = options.getString('query');
      const params = new URLSearchParams({ page: '1', limit: '5' });
      if (query) params.set('q', query);
      const result = await requestNotes(base, `?${params}`);
      const lines = result.data.map(note => `#${note.id}: ${String(note.title).replace(/[\r\n]+/g, ' ').slice(0, 255)}`);
      reply = { content: lines.length ? `Notes (${result.total} matching; showing up to 5):\n${lines.join('\n')}` : 'No notes found.' };
    } else if (action === 'view') {
      reply = noteMessage(await requestNotes(base, `/${id}`));
    } else if (action === 'create' || action === 'update') {
      const body = {};
      for (const [option, field] of [['title', 'title'], ['content', 'content'], ['source_short', 'sourceShort'], ['source_full', 'sourceFull']]) {
        const value = options.getString(option);
        if (value !== null) body[field] = value;
      }
      if (action === 'update' && Object.keys(body).length === 0) {
        reply = { content: 'Provide at least one field to update.' };
      } else {
        const note = await requestNotes(base, action === 'update' ? `/${id}` : '', {
          method: action === 'create' ? 'POST' : 'PUT',
          body: JSON.stringify(body)
        });
        reply = noteMessage(note, action === 'create' ? 'Created' : 'Updated');
      }
    } else if (action === 'delete') {
      if (!options.getBoolean('confirm', true)) {
        reply = { content: 'Deletion cancelled.' };
      } else {
        await requestNotes(base, `/${id}`, { method: 'DELETE' });
        reply = { content: `Deleted note #${id}.` };
      }
    } else {
      throw new Error(`Unknown note action: ${action}`);
    }
    await interaction.editReply({ ...reply, allowedMentions: { parse: [] } });
  } catch (error) {
    console.error(`Discord note command (${action}):`, error);
    const message = error.message === 'Note not found.' ? error.message : 'Note command failed. Check the bot logs and notes API.';
    await interaction.editReply({ content: message, allowedMentions: { parse: [] } });
  }
}

module.exports = { handleNote, noteMessage, notesApiUrl, privateNoteReplies };
