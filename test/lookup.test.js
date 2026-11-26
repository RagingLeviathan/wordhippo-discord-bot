const test = require('node:test');
const assert = require('node:assert/strict');
const { parse, validate, urlFor, lookup } = require('../src/lookup');

test('extracts first sense and example sentences from pages', () => {
  const html = '<div class="wordtype">Noun</div><div class="tabdesc">A seat</div><div class="relatedwords"><a>seat</a><a>bench</a><a>seat</a></div><table id="mainsentencestable"><tr><td>A chair.</td><td>icon</td></tr></table>';
  assert.deepEqual(parse(html, 'definition'), ['A seat']);
  assert.deepEqual(parse(html, 'synonyms'), ['seat', 'bench']);
  assert.deepEqual(parse(html, 'sentences'), ['A chair.']);
});
test('validates input and builds a WordHippo phrase link', () => {
  assert.equal(validate('  Happy Day ', 'synonyms'), 'happy day');
  assert.match(urlFor('happy day', 'synonyms'), /happy_day\.html$/);
  assert.throws(() => validate('../file', 'synonyms'), /Enter an English word/);
  assert.throws(() => validate('chair', 'unknown'), /Unknown lookup/);
});
test('reports upstream failures and unexpected page formats', async () => {
  await assert.rejects(lookup('testing', 'definition', async () => ({ ok: false, status: 429 })), /HTTP 429/);
  await assert.rejects(lookup('testing', 'definition', async () => ({ ok: true, text: async () => '<html></html>' })), /No results found/);
});
