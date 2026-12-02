const names={
  playfulness:'Игривость',
  company:'Душа компании',
  charisma:'Харизма',
  sincerity:'Искренность',
  energy:'Энергичность',
};
const order=Object.keys(names);
export const referenceBud={budA:'playfulness',budB:'company',budStepA:1,budStepB:1};

export function selectedBud(model) {
  const chosen=[[model.budA,model.budStepA],[model.budB,model.budStepB]].filter(([gene])=>gene);
  chosen.sort(([a],[b])=>order.indexOf(a)-order.indexOf(b));
  const key=chosen.map(([gene,step])=>gene+'-'+step).join('+');
  const charisma=chosen.find(([name])=>name==='charisma')?.[1]||0;
  return {charisma,key};
}

export const stepLabel=step=>`шаг ${step} · 100%`;

export function connectBudPanel(model,onChange) {
  const slots=['A','B'].map(key=>{
    const letter=key.toLowerCase();
    const select=document.getElementById('bud-'+letter);
    const slider=document.getElementById('bud-step-'+letter);
    const readout=document.querySelector('output[for='+slider.id+']');
    select.append(new Option('Без гена',''));
    for(const [value,label] of Object.entries(names)) select.append(new Option(label,value));
    select.disabled=false;
    select.addEventListener('change',()=>{ model['bud'+key]=select.value;onChange(); });
    slider.addEventListener('input',()=>{ model['budStep'+key]=Number(slider.value);onChange(); });
    return {key,select,slider,readout};
  });
  return function sync(locked=false) {
    for(const {key,select,slider,readout} of slots) {
      const gene=model['bud'+key];
      const other=model['bud'+(key==='A'?'B':'A')];
      select.value=gene;
      select.disabled=locked;
      for(const option of select.options) option.disabled=Boolean(other&&option.value===other);
      slider.value=model['budStep'+key];
      slider.disabled=locked||!gene;
      readout.value=stepLabel(slider.value);
    }
  };
}
