// Rotate each glass frame about its own center along a rising arc.
const folds = document.getElementById('folds');
for (let i = 0; i <= 42; i++) {
  const t = i / 42;
  const frame = document.createElementNS(folds.namespaceURI, 'use');
  frame.setAttribute('href', '#fold');
  frame.setAttribute('transform',
    'translate(' + (525 - t * 343) + ' ' + (92 + t * 180) + ') skewY(-18) scale(.72 1) rotate(' + (16 - t * 114) + ')');
  frame.setAttribute('fill-opacity', .52 + t * .32);
  folds.append(frame);
}

const detail = document.getElementById('sponsor-detail');
for (const card of document.querySelectorAll('.sponsor-card')) {
  const button = card.querySelector('button');
  const name = card.querySelector('.wordmark');
  button.hidden = false;
  button.setAttribute('aria-label', 'View partnership with ' + name.textContent.trim());
  button.addEventListener('click', () => {
    detail.querySelector('.sponsor-role').textContent = card.querySelector('.sponsor-role').textContent;
    const logo = name.cloneNode(true);
    logo.id = 'detail-name';
    detail.querySelector('#detail-name').replaceWith(logo);
    detail.querySelector('h3').textContent = card.querySelector('.sponsor-activity').textContent;
    detail.querySelector('#detail-story').textContent = card.querySelector('.sponsor-story').textContent;
    detail.showModal();
  });
}
detail.addEventListener('click', event => {
  if (event.target !== detail) return;
  const rect = detail.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right ||
      event.clientY < rect.top || event.clientY > rect.bottom) detail.close();
});
