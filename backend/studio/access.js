import {api,$} from '/api.js';
const setup=!!$('#change');
$('form').onsubmit=async e=>{
  e.preventDefault();
  const form=e.currentTarget, button=form.querySelector('button');
  button.disabled=true;
  $('#notice').textContent='Signing in…';
  try{
    const data=Object.fromEntries(new FormData(form));
    if(setup&&data.password!==data.repeat)throw Error('The passwords don’t match.');
    await api(setup?'admin/password':'studio/login',{method:'POST',data});
    form.reset();
    location.replace('/api/studio');
  }catch(error){$('#notice').textContent=error.message;button.disabled=false;}
};
if(setup)$('#exit').onclick=async()=>{
  try{await api('logout',{method:'POST'});}finally{location.replace('/api/studio');}
};
addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
