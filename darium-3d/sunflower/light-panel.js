export function createLightPanel({renderer,stage,scene,bloom,onEnvironmentChange}) {
  const panel=document.getElementById('materialPanel');
  const toggle=document.getElementById('styleToggle');
  const heading=document.createElement('header');
  const title=document.createElement('strong');
  title.textContent='Настройки света';
  heading.append(title);
  const box=document.createElement('div');
  box.className='style-fields';
  const actions=document.createElement('div');
  actions.className='style-actions';
  const status=document.createElement('p');
  status.id='styleStatus';
  status.setAttribute('role','status');
  panel.append(heading,box,actions,status);
  const bindings=[];
  const values={};

  function add(key,label,initial,min,max,step,onChange) {
    const row=document.createElement('label');
    row.className='style-control';
    const name=document.createElement('span');
    name.textContent=label;
    const field=document.createElement('input');
    Object.assign(field,{type:'range',min,max,step,value:initial});
    const output=document.createElement('output');
    function set(value) {
      values[key]=Number(value);
      field.value=value;
      output.value=String(Math.round(value*100)/100);
      onChange(values[key]);
      renderer.shadowMap.needsUpdate=true;
    }
    field.addEventListener('input',()=>set(field.value));
    row.append(name,field,output);
    box.append(row);
    bindings.push(()=>set(initial));
    set(initial);
  }

  for(const [key,label] of [['key','Основной свет'],['rim','Контровой свет'],['front','Фронтальный свет'],['fill','Заполняющий свет']]) {
    add(key,label,stage.lights[key].intensity,0,650,1,value=>{
      stage.lights[key].intensity=value;
      stage.config.light[key].intensity=value;
    });
  }
  add('environment','Блики HDRI',scene.environmentIntensity,0,2,.01,value=>{
    scene.environmentIntensity=value;
    stage.config.light.env=value;
    onEnvironmentChange?.(value);
  });
  add('exposure','Экспозиция',renderer.toneMappingExposure,.3,2,.02,value=>{renderer.toneMappingExposure=value;});
  add('shadow','Мягкость тени',stage.lights.key.shadow.radius,0,18,.1,value=>{stage.lights.key.shadow.radius=value;});
  add('bloom','Сила свечения',bloom.strength,0,1,.01,value=>{bloom.strength=value;});
  add('bloomRadius','Радиус свечения',bloom.radius,0,1,.01,value=>{bloom.radius=value;});
  add('bloomThreshold','Порог свечения',bloom.threshold,0,2,.02,value=>{bloom.threshold=value;});

  function reset() { for(const binding of bindings) binding(); }
  const resetButton=document.createElement('button');
  resetButton.type='button';
  resetButton.textContent='Сбросить свет';
  resetButton.addEventListener('click',reset);
  const copy=document.createElement('button');
  copy.type='button';
  copy.textContent='Скопировать настройки';
  copy.addEventListener('click',async()=>{
    try {
      await navigator.clipboard.writeText(JSON.stringify(values,null,2));
      status.textContent='Настройки скопированы';
    } catch {
      status.textContent='Браузер закрыл доступ к буферу обмена';
    }
  });
  actions.append(resetButton,copy);
  toggle.addEventListener('click',()=>{
    panel.hidden=!panel.hidden;
    toggle.setAttribute('aria-expanded',String(!panel.hidden));
  });
  return {reset};
}
