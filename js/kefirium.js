const viewer = document.getElementById('lightbox');
const enlarge = document.createElement('button');
enlarge.type = 'button';
enlarge.className = 'button lightbox-close';
viewer.querySelector('form').prepend(enlarge);

function toggleSize(event) {
  const image = viewer.querySelector('img');
  const rect = image.getBoundingClientRect();
  const x = event.target === image ? event.clientX : viewer.clientWidth / 2;
  const y = event.target === image ? event.clientY : viewer.clientHeight / 2;
  const expanded = viewer.toggleAttribute('data-expanded');
  enlarge.textContent = expanded ? 'По ширине' : 'Увеличить';
  // Сохраняем положение выбранной детали при смене масштаба.
  const next = image.getBoundingClientRect();
  viewer.scrollBy(next.left + (x - rect.left) * next.width / rect.width - x,
    next.top + (y - rect.top) * next.height / rect.height - y);
}

enlarge.addEventListener('click', toggleSize);
viewer.addEventListener('click', event => {
  if (event.target.matches('img')) toggleSize(event);
});
window.addEventListener('click', event => {
  const link = event.target.closest('[data-zoom]');
  if (!link || !viewer.open) return;
  viewer.removeAttribute('data-expanded');
  viewer.querySelector('img').toggleAttribute('data-portrait', Boolean(link.closest('.case-responsive')));
  enlarge.textContent = 'Увеличить';
  viewer.scrollTo(0, 0);
});
