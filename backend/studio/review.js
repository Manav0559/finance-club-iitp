import {api,$,el} from '/api.js';
const receipt=location.hash.slice(1);
const content=$('#content'),response=$('#response');
const send=data=>api('review',{method:'POST',data,receipt});

async function screenshot(file){
  if(!file)return null;
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>10000000)
    throw Error('Choose a PNG, JPEG or WebP image up to 10 MB.');
  const image=await createImageBitmap(file).catch(()=>{throw Error('Could not read that image. Try another screenshot.');});
  try{
    const scale=Math.min(1,1920/Math.max(image.width,image.height));
    const canvas=el('canvas');
    canvas.width=Math.max(1,Math.round(image.width*scale));
    canvas.height=Math.max(1,Math.round(image.height*scale));
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='white';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    for(const quality of [.88,.72,.5]){
      const data=canvas.toDataURL('image/jpeg',quality).split(',')[1];
      if(data?.length<1398100)return data;
    }
    throw Error('Please crop the screenshot or choose a smaller image.');
  }finally{image.close();}
}
function display({form,options}){
  // This template is a fixed server asset. Reviewer data is never interpolated.
  content.innerHTML=form;
  response.textContent='';
  const f=$('form'),controls=f.elements;
  for(const [key,items] of Object.entries(options)){
    controls[key].add(new Option('Choose…',''));
    for(const value of items)controls[key].add(new Option(value,value));
  }
  for(const name of ['rating','experience']){
    for(let i=1;i<=5;i++){
      const label=el('label'),input=el('input');
      Object.assign(input,{type:'radio',name,value:String(i),required:true});
      label.append(input,el('span',i));
      $('#'+name).append(label);
    }
  }
  controls.device.onchange=()=>$('#device-label').textContent=(controls.device.value||'Device')+' experience';
  controls.kind.onchange=()=>{
    const bug=controls.kind.value==='Bug';
    $('#bug').hidden=$('#bug').disabled=!bug;
    $('#prompt').textContent=bug?'What happened instead?':'What worked or could be better?';
  };
  f.onsubmit=async event=>{
    event.preventDefault();
    const button=f.querySelector('button');
    if(button.disabled)return;
    button.disabled=true;
    response.textContent='Sending your report…';
    try{
      const data=Object.fromEntries(new FormData(f));
      await send({...data,action:'submit',rating:Number(data.rating),experience:Number(data.experience),
        screenshot:await screenshot($('#shot').files[0])});
      const more=el('button','Review another page','btn main');
      more.onclick=()=>location.reload();
      content.replaceChildren(el('h1','Feedback received'),el('p','Thank you. Your report has reached the master admin’s inbox.'),more);
      response.textContent='';
      more.focus();
    }catch(error){
      response.textContent=error.message;
      response.focus();
      button.disabled=false;
    }
  };
}
async function open(){
  if(!/^[a-f0-9-]{36}$/.test(receipt))throw Error('Open the complete invitation link from the organiser.');
  display(await send({action:'open'}));
}
window.addEventListener('hashchange',()=>location.reload());
open().catch(error=>{response.textContent=error.message;});
