const root = document.documentElement;
const errorMessage = document.createElement('p');
errorMessage.className = 'flower-error';
errorMessage.role = 'alert';
errorMessage.hidden = true;
errorMessage.textContent = 'Не удалось открыть 3D-модель. Закройте её и попробуйте снова.';
document.body.append(errorMessage);

export function showViewerError() {
  root.querySelector('.flower-tools')?.setAttribute('hidden', '');
  errorMessage.hidden = false;
}

export function setupViewer({ controls, bloom, onBloom, water, palette, renderArea }) {
  controls.enabled = false;
  controls.domElement.addEventListener('webglcontextlost', showViewerError, { once: true });
  const toolbar = document.createElement('div');
  toolbar.className = 'flower-tools';
  toolbar.setAttribute('role', 'group');
  toolbar.setAttribute('aria-label', 'Управление 3D-моделью');
  const color = document.createElement('label');
  color.className = 'flower-color';
  color.append('Цвет', palette);
  palette.options[0].textContent = 'Исходный';
  const actions = document.createElement('div');
  actions.className = 'flower-actions';
  toolbar.append(color, actions);
  renderArea.append(toolbar);

  const buttons = [
    { source: bloom, action: onBloom ?? (() => bloom.click()), label: 'Раскрыть бутон', pending: 'Раскрывается…' },
    { source: water, action: () => water.click(), label: 'Полить', pending: 'Идёт полив…' },
  ];
  let active;
  for (const item of buttons) {
    item.button = document.createElement('button');
    item.button.type = 'button';
    item.button.addEventListener('click', () => {
      active = item;
      item.action();
      sync();
    });
    actions.append(item.button);
  }
  function sync() {
    if (active && !active.source.disabled) active = undefined;
    for (const item of buttons) {
      item.button.disabled = Boolean(active) || item.source.disabled;
      item.button.textContent = item === active ? item.pending : item.label;
    }
    palette.disabled = Boolean(active);
  }
  const observer = new MutationObserver(sync);
  buttons.forEach(({ source }) => observer.observe(source, { attributeFilter: ['disabled'] }));
  sync();

  let visible = true;
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; })
      .observe(root);
  }
  return () => visible && !document.hidden;
}
