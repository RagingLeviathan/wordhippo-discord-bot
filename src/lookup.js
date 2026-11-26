const cheerio = require('cheerio');

const paths = {
  definition: 'another-word-for',
  synonyms: 'another-word-for',
  antonyms: 'the-opposite-of',
  sentences: 'sentences-with-the-word'
};
const cache = new Map();
const pending = new Map();

function validate(word, kind) {
  word = typeof word === 'string' ? word.trim().toLowerCase() : '';
  if (!/^[a-z]+(?:[ '-][a-z]+)*$/.test(word) || word.length > 80) {
    throw new Error('Enter an English word or phrase of up to 80 letters.');
  }
  if (!Object.hasOwn(paths, kind)) throw new Error('Unknown lookup type.');
  return word;
}

function urlFor(word, kind) {
  return `https://www.wordhippo.com/what-is/${paths[kind]}/${encodeURIComponent(word.replaceAll(' ', '_'))}.html`;
}

function parse(html, kind) {
  const $ = cheerio.load(html);
  if (kind === 'definition') {
    const text = $('.wordtype').first().nextAll('.tabdesc').first().text().trim();
    return text ? [text] : [];
  }
  const elements = kind === 'sentences'
    ? $('#mainsentencestable tr td:first-child')
    : $('.wordtype').first().nextAll('.relatedwords').first().find('a');
  return [...new Set(elements.toArray().map(element => $(element).text().trim()).filter(Boolean))].slice(0, 100);
}

async function lookup(input, kind, fetcher = fetch) {
  const word = validate(input, kind);
  const key = `${kind}:${word}`;
  const cached = cache.get(key);
  if (cached && Date.now() - cached.time < 3600000) return cached.value;
  if (pending.has(key)) return pending.get(key);
  const job = (async () => {
    const url = urlFor(word, kind);
    const response = await fetcher(url, { signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'WordLookupBot/1.0' } });
    if (!response.ok) throw new Error(`WordHippo returned HTTP ${response.status}.`);
    const html = await response.text();
    if (html.length > 3000000) throw new Error('WordHippo response was unexpectedly large.');
    const results = parse(html, kind);
    if (!results.length) throw new Error('No results found, or WordHippo changed its page format.');
    const value = { word, kind, url, results };
    if (cache.size >= 200) cache.delete(cache.keys().next().value);
    cache.set(key, { time: Date.now(), value });
    return value;
  })();
  pending.set(key, job);
  try { return await job; } finally { pending.delete(key); }
}

module.exports = { lookup, parse, validate, urlFor };
