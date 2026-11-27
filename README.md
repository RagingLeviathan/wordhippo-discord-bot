# WordHippo Discord bot

Search WordHippo for definitions, synonyms, antonyms, and example sentences through `/word` or a local dashboard. This is inspired by [WordHippo Lite](https://github.com/glenthemes/wordhippo-lite), but does not use its old `wordhippo` dependency: that package has unpatched dependency vulnerabilities. Instead, the bot reads the corresponding WordHippo pages using a maintained parser.

**Permission:** WordHippo's [terms](https://www.wordhippo.com/what-is/info/terms.html) restrict automated copying and public display. Use this application only with the necessary prior written permission and within its scope, including permission to display results in your Discord server. The user of this project confirmed having permission; it is not automatically granted to others.

## Setup

1. Install Node.js 20 or newer. Run `npm install` in this folder (`npm.cmd` if PowerShell blocks npm).
2. Copy `.env-example` to `.env`. Never share or commit `.env` or your bot token.
3. In the [Discord Developer Portal](https://discord.com/developers/applications), create a bot, add it to your server with `bot` and `applications.commands` scopes, then set `DISCORD_TOKEN`, `DISCORD_CLIENT_ID` (application ID), and `DISCORD_GUILD_ID` (server ID). Optionally set `DISCORD_OWNER_ID` to your Discord user ID to restrict command use. Without it, everyone able to use the command can query it.
4. Run `npm run register-commands`, then `npm start`. Open http://localhost:3102. Registration replaces this application's guild commands in the configured server with `/word` and `/note`. Without a Discord token the dashboard still works; skip step 3 and registration if desired.

The dashboard binds only to `127.0.0.1`; it has no login and must not be exposed to a network. Set `PORT` in `.env` to change the port. No privileged Discord intents are required. Run `npm test` for focused tests.

The dashboard chooses a Moo Deng banner at random when it loads and switches between the two banners every 10 seconds.

## Discord commands

The bot has one slash command, `/word`, with two required options: `word` and `type`. Type `/word` in Discord, enter a word or phrase, and select one of these lookup types:

| Type | Example | Result |
| --- | --- | --- |
| Definition | `/word word:happy type:Definition` | Definition of the first sense. |
| Synonyms | `/word word:happy type:Synonyms` | Related words for the first sense. |
| Antonyms | `/word word:happy type:Antonyms` | Opposites for the first sense. |
| Example sentences | `/word word:happy type:Example sentences` | Up to three example sentences in Discord. |

Words and phrases can be up to 80 characters and must contain English letters, with spaces, apostrophes, or hyphens between words. If `DISCORD_OWNER_ID` is set, only that user can run the command; otherwise, anyone able to use it can query the bot. Successful responses are visible in the channel.

The bot returns the first sense's definition or related words, or up to 100 example sentences. Discord responses are shortened and link to WordHippo for more. Results are cached in memory for one hour, not saved permanently. The unofficial HTML format can change or the site can block requests; failures are reported. Do not exceed the limits of your permission.

## Notes commands

Start the notes app backend and its MySQL database before using `/note`. The bot calls `http://127.0.0.1:5000/api/notes` by default; set `NOTES_API_URL` if the backend uses another local port or path. Only HTTP loopback URLs are accepted. The dashboard remains bound to localhost.

If the notes API returns a server error, the bot's console logs the HTTP status and any reference ID supplied by the backend. Find the same ID in the notes backend console for diagnostic codes. These logs are not saved to a file.

- `/note create` requires a title and content and accepts optional source fields.
- `/note find` lists up to five recent or matching notes with their IDs. Provide a query to narrow the results.
- `/note view` displays a note by ID.
- `/note update` changes only the supplied fields of the specified ID.
- `/note delete` requires an ID and `confirm: true`; `confirm: false` cancels.

Note replies are visible in the channel by default. Set `NOTES_REPLIES_PRIVATE=true` to make them ephemeral (visible only to the requesting user); `false` restores public replies. This does not affect `/word`. Discord still receives command inputs and replies, including private replies. Set `DISCORD_OWNER_ID` to restrict both commands to that user; otherwise anyone permitted to use the commands can access and modify notes.

Successful create and update replies, and note views, show the title, content, source fields, and creation time in a formatted Discord embed. If the details exceed Discord's embed limits, the complete note is included in a text attachment instead.

When a matching shared source tag has origin options, note replies also show whether it was taken from a copybook or directly from a book. Set these options on the notes dashboard's Source Tags page; Discord commands do not need additional fields.
