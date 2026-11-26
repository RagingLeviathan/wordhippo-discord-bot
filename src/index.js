require('dotenv').config();
const path = require('node:path');
const express = require('express');
const { Client, Events, GatewayIntentBits, MessageFlags } = require('discord.js');
const { lookup } = require('./lookup');
const { handleNote, privateNoteReplies } = require('./notes');

const noteRepliesPrivate = privateNoteReplies(process.env.NOTES_REPLIES_PRIVATE);

const app = express();
app.use((req, res, next) => {
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(req.headers.host || '') || req.get('sec-fetch-site') === 'cross-site') {
    return res.status(403).send('Local access only.');
  }
  next();
});
app.use(express.static(path.join(__dirname, '../public')));
app.get('/api/word', async (req, res) => {
  try { res.json(await lookup(req.query.word, req.query.type)); }
  catch (error) { console.error('Word lookup:', error.message); res.status(400).json({ error: error.message }); }
});
const port = Number(process.env.PORT || 3102);
app.listen(port, '127.0.0.1', () => console.log(`Dashboard: http://localhost:${port}`));

if (process.env.DISCORD_TOKEN) {
  const client = new Client({ intents: [GatewayIntentBits.Guilds] });
  client.once(Events.ClientReady, () => console.log(`Discord connected as ${client.user.tag}`));
  client.on('interactionCreate', async interaction => {
    if (!interaction.isChatInputCommand() || !['word', 'note'].includes(interaction.commandName)) return;
    if (process.env.DISCORD_OWNER_ID && interaction.user.id !== process.env.DISCORD_OWNER_ID) {
      await interaction.reply({ content: 'This bot is restricted to its owner.', flags: MessageFlags.Ephemeral }); return;
    }
    if (interaction.commandName === 'note') {
      await handleNote(interaction, noteRepliesPrivate);
      return;
    }
    await interaction.deferReply();
    try {
      const result = await lookup(interaction.options.getString('word', true), interaction.options.getString('type', true));
      const body = result.results.slice(0, result.kind === 'sentences' ? 3 : 15).map(x => `• ${x}`).join('\n').slice(0, 3500);
      await interaction.editReply({ embeds: [{ title: `${result.word} — ${result.kind}`.slice(0, 256), url: result.url, description: body, footer: { text: 'Source: WordHippo' } }], allowedMentions: { parse: [] } });
    } catch (error) {
      console.error('Discord word lookup:', error.message);
      await interaction.editReply({ content: `Lookup failed: ${error.message}`, allowedMentions: { parse: [] } });
    }
  });
  client.login(process.env.DISCORD_TOKEN).catch(error => { console.error('Discord login failed:', error.message); process.exitCode = 1; });
} else console.log('Discord disabled: set DISCORD_TOKEN to connect.');
