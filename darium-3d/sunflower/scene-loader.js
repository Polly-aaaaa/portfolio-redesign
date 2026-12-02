export function createSceneLoader(overlay) {
  const ring=overlay.querySelector('.ring');
  const bar=ring.querySelector('.bar');
  const percent=ring.querySelector('.pct');
  const spark=ring.querySelector('.spark');
  const caption=overlay.querySelector('.cap');
  const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let shown=0,target=0,previous=performance.now(),frame,stopped=false;

  function set(progress,label) {
    if(stopped) return;
    target=Math.max(target,Math.min(1,progress));
    if(label) caption.textContent=label;
    if(frame===undefined) {
      previous=performance.now();
      frame=requestAnimationFrame(tick);
    }
  }

  function tick(now) {
    frame=undefined;
    shown=reducedMotion ? target : target+(shown-target)*Math.exp(-(now-previous)/140);
    previous=now;
    if(target-shown<.002) shown=target;
    const value=shown===1 ? 100 : Math.min(99,Math.round(shown*100));
    bar.setAttribute('stroke-dashoffset',(100-shown*100).toFixed(2));
    ring.setAttribute('aria-valuenow',value);
    percent.textContent=value+'%';
    const angle=shown*2*Math.PI-Math.PI/2;
    spark.style.transform=`translate(${58*Math.cos(angle)}px, ${58*Math.sin(angle)}px)`;
    spark.style.opacity=shown>0 && shown<1 ? '1' : '0';
    if(shown===1) {
      stopped=true;
      if(reducedMotion) overlay.remove();
      else {
        setTimeout(()=>overlay.classList.add('out'),250);
        setTimeout(()=>overlay.remove(),1250);
      }
    } else if(shown<target) frame=requestAnimationFrame(tick);
  }

  function fail(message) {
    stopped=true;
    cancelAnimationFrame(frame);
    ring.style.display='none';
    caption.setAttribute('role','alert');
    caption.textContent=message;
    const retry=document.createElement('button');
    retry.type='button';
    retry.textContent='Обновить страницу';
    retry.addEventListener('click',()=>location.reload());
    overlay.append(retry);
  }

  return {set,fail};
}

export async function fetchSceneModel(urls,expectedBytes,onProgress) {
  let received=0;
  function advance(bytes) {
    received+=bytes;
    onProgress(Math.min(1,received/expectedBytes));
  }

  const parts=await Promise.all(urls.map(async url=>{
    const response=await fetch(url);
    if(!response.ok || response.headers.get('content-type')?.includes('text/html')) {
      throw Error('Не удалось загрузить файл 3D-модели');
    }
    if(!response.body) {
      const bytes=new Uint8Array(await response.arrayBuffer());
      advance(bytes.byteLength);
      return [bytes];
    }
    const reader=response.body.getReader();
    const chunks=[];
    while(true) {
      const {value,done}=await reader.read();
      if(done) return chunks;
      chunks.push(value);
      advance(value.byteLength);
    }
  }));

  if(received!==expectedBytes) throw Error('Файл 3D-модели загрузился не полностью');
  const model=new Uint8Array(received);
  let offset=0;
  for(const chunks of parts) for(const chunk of chunks) {
    model.set(chunk,offset);
    offset+=chunk.byteLength;
  }
  const header=new DataView(model.buffer);
  if(header.getUint32(0,true)!==0x46546c67 || header.getUint32(8,true)!==received) {
    throw Error('Загруженный файл 3D-модели повреждён');
  }
  return model.buffer;
}
