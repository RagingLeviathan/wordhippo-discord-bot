const banners = ['/moo-deng-big-yawn-pixel-banner.png', '/moo-deng-boot-nudge-pixel-banner.png'];
const banner = document.querySelector('#banner');
let bannerIndex = Math.floor(Math.random() * banners.length);
banner.src = banners[bannerIndex];
setInterval(() => {
  bannerIndex = (bannerIndex + 1) % banners.length;
  banner.src = banners[bannerIndex];
}, 10000);

const form = document.querySelector('#form');
form.addEventListener('submit', async event => {
  event.preventDefault();
  const status = document.querySelector('#status'), result = document.querySelector('#result');
  result.hidden = true; status.textContent = 'Searching WordHippo…';
  const query = new URLSearchParams({ word: document.querySelector('#word').value, type: document.querySelector('#type').value });
  try {
    const response = await fetch(`/api/word?${query}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    document.querySelector('#heading').textContent = `${data.word} — ${data.kind}`;
    document.querySelector('#source').href = data.url;
    const items = document.querySelector('#items'); items.replaceChildren();
    data.results.forEach(value => { const li = document.createElement('li'); li.textContent = value; items.append(li); });
    result.hidden = false; status.textContent = `${data.results.length} result(s)`;
  } catch (error) { status.textContent = error.message; }
});
