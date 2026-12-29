// Liga o app ao Supabase, no lugar do banco que ele usava dentro do Claude.
(()=>{
const URL_PROJETO='https://dukqymnoyyunieckhtns.supabase.co', CHAVE='sb_publishable_dwvPgS6WIkACpae1Sw5XJQ_pB0hfdF_';
const sb=supabase.createClient(URL_PROJETO,CHAVE), BASE=URL_PROJETO+'/storage/v1/object/public/midia/';
window.MIDIA=BASE;
let uid, perfil;
const eu=(async()=>{
  const {data:{session}}=await sb.auth.getSession();
  if(!session){location.replace('index.html');return new Promise(()=>{})}
  uid=session.user.id;
  const r=await sb.from('perfis').select().eq('id',uid).single();
  if(r.error)throw Error('Não foi possível abrir o seu perfil.');
  perfil=r.data;
  const p=await sb.from('docs').select('id').eq('col','profiles').eq('id',uid);
  if(!p.error&&!p.data.length)await sb.from('docs').insert({col:'profiles',id:uid,data:{name:perfil.nome,user:perfil.usuario}});
  return uid;
})();
const erro=e=>{if(e)throw Error(e.message)};
const vigias=new Set();
async function rodar(v){
  try{const dados=await v.ler(), j=JSON.stringify(dados);if(j!==v.ultimo){v.ultimo=j;v.cb(v.montar(dados))}}
  catch(e){v.falha?.(e)}
}
const vigiar=v=>{vigias.add(v);rodar(v);return()=>vigias.delete(v)};
const atualizar=col=>Promise.all([...vigias].filter(v=>!col||v.col===col).map(rodar));
setInterval(()=>{if(!document.hidden)atualizar()},30000);
addEventListener('focus',()=>atualizar());
async function lista(col){
  const tudo=[];
  for(let i=0;;i+=1000){const r=await sb.from('docs').select('id,data').eq('col',col).order('id').range(i,i+999);erro(r.error);tudo.push(...r.data);if(r.data.length<1000)return tudo}
}
async function um(col,id){const r=await sb.from('docs').select('data').eq('col',col).eq('id',id);erro(r.error);return r.data[0]?.data??null}
async function gravar(col,id,data){
  if(col==='profiles'&&id===uid&&data.user&&(data.user!==perfil.usuario||data.name!==perfil.nome)){
    const u=String(data.user).toLowerCase();
    if(!/^[a-z0-9._]{3,20}$/.test(u))throw Error('O usuário deve ter de 3 a 20 letras sem acento, números, ponto ou _.');
    const nome=(data.name||u).slice(0,40), r=await sb.from('perfis').update({usuario:u,nome}).eq('id',uid);
    if(r.error)throw Error(r.error.code==='23505'?'Esse usuário já existe.':r.error.message);
    perfil={...perfil,usuario:u,nome};data={...data,user:u};
  }
  const r=await sb.from('docs').update({data}).eq('col',col).eq('id',id).select('id');erro(r.error);
  if(!r.data.length)erro((await sb.from('docs').insert({col,id,data})).error);
  await atualizar(col);
}
const ref=(col,id)=>({
  set:d=>gravar(col,id,d),
  update:async d=>gravar(col,id,{...(await um(col,id)),...d}),
  delete:async()=>{erro((await sb.from('docs').delete().eq('col',col).eq('id',id)).error);await atualizar(col)},
  onSnapshot:(cb,falha)=>vigiar({col,cb,falha,ler:()=>um(col,id),montar:d=>({exists:d!==null,data:()=>d||{}})})
});
const db={
  doc:caminho=>{const p=caminho.split('/'),id=p.pop();return ref(p.join('/'),id)},
  collection:col=>({doc:id=>ref(col,id),onSnapshot:(cb,falha)=>vigiar({col,cb,falha,ler:()=>lista(col),montar:l=>({docs:l.map(x=>({id:x.id,data:()=>x.data}))})})})
};
const user={id:async()=>uid,isOwner:async()=>perfil.papel==='dona',canEdit:async()=>perfil.papel!=='membro'};
async function enviar(arq,nome,tipo){
  const r=await sb.storage.from('midia').upload(nome,arq,{contentType:tipo||arq.type});
  if(r.error&&!/exists|duplicate/i.test(r.error.message))throw Error('Não foi possível enviar o arquivo. Use uma imagem ou PDF de até 32 MB.');
}
const assets={upload:async f=>{const id=crypto.randomUUID();await enviar(f,id);return{id}}};
window.claude={use:async n=>{await eu;return n==='db'?db:n==='user'?user:n==='assets'?assets:null}};

// Trazer os dados do app antigo (só a dona)
async function importar(arquivo,aviso){
  const pacote=JSON.parse(await arquivo.text());
  if(!pacote.me||!Array.isArray(pacote.docs))throw Error('Esse não é o arquivo exportado pelo app.');
  const nomes=Object.keys(pacote.files||{});
  for(const [i,nome] of nomes.entries()){
    aviso(`Enviando imagens: ${i+1} de ${nomes.length}`);
    const blob=await (await fetch(pacote.files[nome])).blob();
    await enviar(blob,nome,blob.type);
  }
  const docs=JSON.parse(JSON.stringify(pacote.docs).split(pacote.me).join(uid));
  for(const [i,d] of docs.entries()){
    aviso(`Copiando registros: ${i+1} de ${docs.length}`);
    const col=d.col.replace('data/users/ME','data/users/'+uid);
    if(col==='profiles'){if(d.id!==uid)continue;d.data={...d.data,user:perfil.usuario}}
    if(col==='amizades')continue;
    await gravar(col,d.id,d.data);
  }
  aviso('Pronto! Tudo foi copiado.');
}
// Só coloca capas do app antigo nos registros que já estão aqui. Não apaga nem repete nada.
async function completarCapas(arquivo,aviso){
  const pacote=JSON.parse(await arquivo.text());
  if(!pacote.me||!Array.isArray(pacote.docs))throw Error('Esse não é o arquivo exportado pelo app.');
  const tipo=t=>['Livro','Filme','Série','Álbum','Artista'].find(x=>String(t).includes(x))||'';
  const nome=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  const capas=new Map(),guardar=(t,n,i)=>{const k=tipo(t)+'|'+nome(n);if(n&&i&&!capas.has(k))capas.set(k,i)};
  for(const {col,data:d} of pacote.docs){
    if(col==='logs')(d.itens||[d]).forEach(l=>guardar(l.tipo,l.title,l.img));
    if(col==='profiles'&&d){(d.favs||[]).forEach(f=>f&&guardar(f.tipo,f.nome,f.img));(d.shelves||[]).forEach(e=>(e.livros||[]).forEach(b=>guardar('Livro',b.t,b.img)))}
    if(col==='leituras'||col==='coletivas')guardar('Livro',d.title,d.img);
  }
  const meus=(await lista('logs')).filter(x=>x.data.by===uid);
  if(!meus.length)throw Error('Você ainda não tem registros aqui. Use "Trazer dados do app antigo".');
  const enviadas=new Set();let n=0,sem=0;
  for(const [i,x] of meus.entries()){
    aviso(`Procurando capas: ${i+1} de ${meus.length}`);
    let mudou=false;
    for(const l of x.data.itens||[x.data]){
      const c=capas.get(tipo(l.tipo)+'|'+nome(l.title))||l.img;
      if(!c){sem++;continue}
      if(pacote.files?.[c]&&!enviadas.has(c)){const blob=await (await fetch(pacote.files[c])).blob();await enviar(blob,c,blob.type);enviadas.add(c)}
      if(!l.img){l.img=c;n++;mudou=true}
    }
    if(mudou)await gravar('logs',x.id,x.data);
  }
  await atualizar();
  aviso(`Pronto! ${n} capas colocadas. ${sem} registros não tinham capa no app antigo.`);
}
addEventListener('DOMContentLoaded',async()=>{
  await eu;
  const s=document.createElement('section');
  s.innerHTML='<h2>Conta</h2><p><a href="index.html?conta">Usuário, senha, contato e sair</a></p>'+(perfil.papel==='dona'?'<h3>Trazer dados do app antigo</h3><p>Escolha o arquivo culture-reset-dados.json.</p><input type="file" accept=".json,application/json" id="antigo"><p id="antigoMsg" aria-live="polite"></p><h3>Trazer só as capas</h3><p>Para registros que já estão aqui e vieram sem capa. Use o mesmo arquivo.</p><input type="file" accept=".json,application/json" id="capasAntigas"><p id="capasMsg" aria-live="polite"></p>':'');
  document.querySelector('#cfg').append(s);
  if(!window.estaInstalado?.()){const i=document.createElement('section');i.innerHTML='<h2>Baixar o app</h2><button type="button">Instalar app</button><p aria-live="polite"></p>';i.querySelector('button').onclick=()=>window.instalarApp(t=>i.querySelector('p').textContent=t);document.querySelector('#cfg').append(i)}
  const c=s.querySelector('#antigo');
  const k=s.querySelector('#capasAntigas');
  if(k)k.onchange=async()=>{const m=t=>s.querySelector('#capasMsg').textContent=t;k.disabled=true;try{await completarCapas(k.files[0],m)}catch(e){m(e.message)}k.disabled=false;k.value=''};
  if(c)c.onchange=async()=>{const m=t=>s.querySelector('#antigoMsg').textContent=t;c.disabled=true;try{await importar(c.files[0],m)}catch(e){m(e.message)}c.disabled=false;c.value=''};
});
})();
