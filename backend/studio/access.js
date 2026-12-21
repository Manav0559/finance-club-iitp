import {api,$} from '/api.js';
$('#login').onsubmit=async e=>{
  e.preventDefault();
  const form=e.currentTarget, button=form.querySelector('button');
  button.disabled=true;
  $('#notice').textContent='Signing in…';
  try{
    await api('studio/login',{method:'POST',data:Object.fromEntries(new FormData(form))});
    form.reset();
    location.replace('/api/studio');
  }catch(error){$('#notice').textContent=error.message;button.disabled=false;}
};
addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
