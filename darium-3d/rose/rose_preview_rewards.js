import {createDay7Ornaments, masks, preloadDay7Catalog} from './day7-ornaments.js?v=142';

export {preloadDay7Catalog};

const milestones = [
  {count: 100, name: 'Востребованность'},
  {count: 1000, name: 'Признание', engraving: 'honesty'},
  {count: 10000, name: 'Слава', engraving: 'justice'},
];
const milestoneFor = count => milestones.findLast(item => count >= item.count);
const validViews = count => Number.isSafeInteger(count) && count >= 0;

export function connectPreviewRewards(dome, params) {
  const input = document.getElementById('view-count');
  const glass = document.getElementById('domeOn');
  const dissolve = document.getElementById('domeDis');
  const reset = document.getElementById('reset-views');
  const list = document.getElementById('view-milestones');
  const format = new Intl.NumberFormat('ru-RU');
  const rows = milestones.map(item => {
    const row = document.createElement('li');
    const count = document.createElement('span');
    const name = document.createElement('span');
    const status = document.createElement('span');
    count.className = 'milestone-count';
    count.textContent = format.format(item.count);
    name.textContent = item.name;
    status.className = 'milestone-status';
    row.append(count, name, status);
    list.append(row);
    return {item, row, status};
  });

  const requestedViews = Number(params.get('views'));
  let views = validViews(requestedViews) ? requestedViews : 0;
  let locked = false;
  dome.on = Boolean(milestoneFor(views)) && params.get('glass') !== '0';
  dome.visible = dome.on;
  input.value = views;

  function syncControls() {
    input.disabled = reset.disabled = locked;
    glass.checked = dome.on;
    glass.disabled = locked || !milestoneFor(views);
    dissolve.disabled = locked || !dome.on;
    dissolve.value = dome.dissolve;
  }

  function renderMilestones() {
    dome.setDay7({gene: milestoneFor(views)?.engraving, step: 1});
    for (const {item, row, status} of rows) {
      const reached = views >= item.count;
      row.toggleAttribute('data-reached', reached);
      status.textContent = reached ? 'Открыто' : 'Закрыто';
    }
    syncControls();
  }

  function changeViews(count) {
    if (locked || !validViews(count)) return;
    const previous = milestoneFor(views);
    const next = milestoneFor(count);
    views = count;
    if (next === previous) return;
    dome.on = Boolean(next);
    dome.dissolve = 0;
    renderMilestones();
  }

  input.addEventListener('input', () => changeViews(input.valueAsNumber));
  input.addEventListener('change', () => { input.value = views; });
  reset.addEventListener('click', () => { changeViews(0); input.value = views; });
  glass.addEventListener('input', () => {
    if (glass.disabled) return;
    dome.on = glass.checked;
    dome.dissolve = 0;
    syncControls();
  });
  dissolve.addEventListener('input', () => { if (!dissolve.disabled) dome.dissolve = dissolve.valueAsNumber; });
  renderMilestones();

  return {
    lock(shouldLock) { locked = shouldLock; syncControls(); },
    syncDissolve() { dissolve.value = dome.dissolve; },
  };
}

export function connectDay7Panel(options, params) {
  const ornaments = createDay7Ornaments(options);
  const input = document.getElementById('talisman');
  const slider = document.getElementById('talisman-step');
  const output = document.querySelector('output[for="talisman-step"]');
  const status = document.getElementById('talisman-status');
  const panel = input.closest('fieldset');
  for (const {id, name} of masks) input.add(new Option(name, id));
  input.value = masks.find(gene => gene.id === params.get('talisman'))?.id ?? '';
  slider.value = Math.max(1, Math.min(3, Number.parseInt(params.get('talisman-step'), 10) || 1));
  let revision = 0;
  let frame;
  let loadingTimer;
  let paintPanelFirst = false;

  function selectOrnament() {
    const gene = masks.find(item => item.id === input.value);
    if (!gene) slider.value = 1;
    const step = slider.valueAsNumber;
    slider.disabled = !gene;
    output.value = `шаг ${step}`;
    const selection = ++revision;
    cancelAnimationFrame(frame);
    clearTimeout(loadingTimer);
    status.textContent = '';
    if (!gene) {
      ornaments.clear();
      return;
    }

    const commit = assets => {
      if (selection !== revision) return;
      ornaments.show(gene, step, assets);
      clearTimeout(loadingTimer);
      status.textContent = '';
    };
    const ready = ornaments.readySteps(gene.id, step);
    if (ready) {
      commit(ready);
      return;
    }
    loadingTimer = setTimeout(() => { status.textContent = 'Загружаю талисман…'; }, 250);
    frame = requestAnimationFrame(async () => {
      try {
        commit(await ornaments.loadSteps(gene.id, step));
      } catch (error) {
        if (selection !== revision) return;
        input.value = '';
        selectOrnament();
        status.textContent = 'Не удалось загрузить талисман. Выберите ген ещё раз.';
        console.error(error);
      }
    });
  }

  return {
    prepareStartup: ornaments.prepareStartup,
    updateGlide: ornaments.updateGlide,
    enable() {
      input.disabled = false;
      for (const event of ['focusin', 'pointerdown', 'keydown', 'input']) {
        panel.addEventListener(event, () => { paintPanelFirst = true; });
      }
      input.addEventListener('change', selectOrnament);
      slider.addEventListener('input', selectOrnament);
      selectOrnament();
    },
    prioritizePanel() {
      if (paintPanelFirst) {
        paintPanelFirst = false;
        return true;
      }
      return document.activeElement === input && CSS.supports('selector(select:open)') && input.matches(':open');
    },
  };
}
