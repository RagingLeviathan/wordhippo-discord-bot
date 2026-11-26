const { SlashCommandBuilder } = require('discord.js');
const word = new SlashCommandBuilder()
  .setName('word').setDescription('Look up a word on WordHippo')
  .addStringOption(option => option.setName('word').setDescription('Word or phrase').setRequired(true).setMaxLength(80))
  .addStringOption(option => option.setName('type').setDescription('Type of lookup').setRequired(true)
    .addChoices(
      { name: 'Definition', value: 'definition' }, { name: 'Synonyms', value: 'synonyms' },
      { name: 'Antonyms', value: 'antonyms' }, { name: 'Example sentences', value: 'sentences' }
    ));

const note = new SlashCommandBuilder()
  .setName('note').setDescription('Manage notes')
  .addSubcommand(command => command.setName('create').setDescription('Create a note')
    .addStringOption(option => option.setName('title').setDescription('Note title').setRequired(true).setMaxLength(255))
    .addStringOption(option => option.setName('content').setDescription('Note content').setRequired(true).setMaxLength(4000))
    .addStringOption(option => option.setName('source_short').setDescription('Short source').setMaxLength(255))
    .addStringOption(option => option.setName('source_full').setDescription('Full source').setMaxLength(4000)))
  .addSubcommand(command => command.setName('find').setDescription('Find notes and their IDs')
    .addStringOption(option => option.setName('query').setDescription('Text to search for').setMaxLength(200)))
  .addSubcommand(command => command.setName('view').setDescription('View a note')
    .addIntegerOption(option => option.setName('id').setDescription('Note ID').setRequired(true).setMinValue(1)))
  .addSubcommand(command => command.setName('update').setDescription('Update fields of a note')
    .addIntegerOption(option => option.setName('id').setDescription('Note ID').setRequired(true).setMinValue(1))
    .addStringOption(option => option.setName('title').setDescription('New title').setMaxLength(255))
    .addStringOption(option => option.setName('content').setDescription('New content').setMaxLength(4000))
    .addStringOption(option => option.setName('source_short').setDescription('New short source').setMaxLength(255))
    .addStringOption(option => option.setName('source_full').setDescription('New full source').setMaxLength(4000)))
  .addSubcommand(command => command.setName('delete').setDescription('Delete a note')
    .addIntegerOption(option => option.setName('id').setDescription('Note ID').setRequired(true).setMinValue(1))
    .addBooleanOption(option => option.setName('confirm').setDescription('Set true to permanently delete').setRequired(true)));

module.exports = [word.toJSON(), note.toJSON()];
