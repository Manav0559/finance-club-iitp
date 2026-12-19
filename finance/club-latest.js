import {api, card, $} from './api.js';
const mount = $('#club-latest');
if (mount) {
  mount.hidden = true;
  try {
    const {posts} = await api('posts');
    if (posts.length) {
      const block = document.createElement('div');
      block.className = 'wrap';
      block.innerHTML = '<div class="fc-heading"><h2>Latest from the club</h2><a href="club.html">View all ↗</a></div><div class="fc-grid"></div>';
      block.lastElementChild.append(...posts.slice(0,3).map(card));
      mount.replaceChildren(block);
      mount.hidden = false;
      window.ScrollTrigger?.refresh();
    }
  } catch {
    // This enhancement is optional. The publications page has an offline archive.
  }
}
