'use strict';
const $=s=>document.querySelector(s);
const engine=globalThis.WellioPricing;
const offline=Array.isArray(window.preview?.products);
const storageKey='wellio-manager-conditions-v1';
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cash=n=>n.toLocaleString('ru-RU')+' ₽';
const stamp=t=>new Date(t).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'});
const modal=$('#dialog');
const selected=new Set();
let data,busy=false;
const products=new Map(),initial=new Map(),draft=new Map(),dirty=new Set(),invalid=new Set();
const raw=r=>({unit:r.unit,text:String(r.unit==='pct'?r.value/100:r.value).replace('.',',')});
const edit=r=>({discount:raw(r.discount),reward:raw(r.reward)});
const diff=(a,b)=>a.unit!==b.unit||a.value!==b.value;
function parse(r){
  const s=r.text.trim().replace(',','.');
  if(!/^\d{1,9}$/.test(s)&&!(r.unit==='pct'&&/^\d{1,3}\.\d{1,2}$/.test(s)))
    throw Error(r.unit==='pct'?'Введите процент с точностью до сотых.':'Укажите целую сумму в рублях.');
  return {unit:r.unit,value:Math.round(Number(s)*(r.unit==='pct'?100:1))};
}
function rulesFor(id){
  const d=draft.get(id);
  return {discount:parse(d.discount),reward:parse(d.reward)};
}
function shown(){
  const q=$('#query').value.trim().toLowerCase().split(/\s+/);
  const c=$('#category').value;
  return data.products.filter(p=>(!c||c===p.category)&&q.every(w=>('wellio '+p.name+' '+p.id+' '+p.category).toLowerCase().includes(w)));
}
function status(text,cls=''){
  $('#message').textContent=text;
  $('#message').className=cls;
}
function updateBar(){
  $('#save').disabled=!dirty.size||!!invalid.size||busy;
  $('#cancel').disabled=!dirty.size||busy;
  const ids=shown().map(p=>p.id),n=ids.filter(id=>selected.has(id)).length;
  $('#all').checked=n>0&&n===ids.length;
  $('#all').indeterminate=n>0&&n<ids.length;
  $('#all').disabled=!ids.length;
  $('#number').textContent=ids.length;
  $('#bulk').disabled=!(ids.length||selected.size);
  $('#bulk').lastChild.textContent=selected.size?'Изменить ('+selected.size+')':'Изменить группу';
  const hidden=[...dirty].filter(id=>!ids.includes(id)).length;
  if(invalid.size)status('Проверьте значения в строках · '+invalid.size+(hidden?' (есть скрытые изменения)':''),'error');
  else if(dirty.size)status('Изменено товаров · '+dirty.size+(hidden?' · Скрыто фильтром '+hidden:''),'saved');
  else status(offline?'Демо · сохранение в этом браузере':data.manager.name+' · '+(data.history.length?'Сохранено '+stamp(data.history[0].created):'Условия из каталога'));
}
function box(key,r,id){
  const title=(key==='discount'?'Скидка клиенту':'Вознаграждение дизайнеру')+' '+id;
  return '<div class="inputbox"><input inputmode="decimal" autocomplete="off" maxlength="12" aria-label="'+title+'" data-field="'+key+'" value="'+esc(r.text)+'"><select aria-label="Единица · '+title+'" data-unit="'+key+'"><option value="rub" '+(r.unit==='rub'?'selected':'')+'>₽</option><option value="pct" '+(r.unit==='pct'?'selected':'')+'>%</option></select></div>';
}
function row(p){
  const d=draft.get(p.id);
  return '<article class="lineitem layout" data-sku="'+p.id+'"><input type="checkbox" class="choose" aria-label="Выбрать '+p.id+'" '+(selected.has(p.id)?'checked':'')+'>'+
    '<div class="product"><img src="'+(window.pictures?.[p.images[0]]||'assets/'+p.images[0]+'.webp')+'" alt=""><div>'+p.name+'<small>'+p.id+'</small></div></div>'+
    '<div class="retail"><span class="mini">Розница</span>'+cash(p.retail)+'</div>'+
    '<div class="discountbox"><span class="mini">Скидка клиенту</span>'+box('discount',d.discount,p.id)+'</div>'+
    '<div class="result"><span class="mini">Цена для клиента</span><output></output></div>'+
    '<div class="rewardbox"><span class="mini">Дизайнеру</span>'+box('reward',d.reward,p.id)+'</div>'+
    '<div class="amount"><span class="mini">К выплате</span><output></output></div>'+
    '<button class="retire" title="Отменить правки в строке" aria-label="Отменить правки '+p.id+'"><svg viewBox="0 0 24 24"><path d="M4 5v6h6M4 11a8 8 0 1 1 1.5 6"/></svg></button><div class="error"></div></article>';
}
function recalc(id,element){
  const p=products.get(id),base=initial.get(id);
  let result,error='';
  try{
    const rules=rulesFor(id);
    result=engine.calculate(p,rules);
    invalid.delete(id);
    if(diff(base.discount,rules.discount)||diff(base.reward,rules.reward))dirty.add(id);
    else dirty.delete(id);
  }catch(e){dirty.add(id);invalid.add(id);error=e.message}
  if(!element)return;
  element.classList.toggle('dirty',dirty.has(id));
  element.classList.toggle('invalid',invalid.has(id));
  element.classList.toggle('selected',selected.has(id));
  element.querySelector('.retire').disabled=!dirty.has(id);
  element.querySelector('.error').textContent=error;
  element.querySelector('.amount output').textContent=result?cash(result.reward):'—';
  element.querySelector('.result output').textContent=result?cash(result.price):'—';
}
function render(){
  const list=shown();
  $('#rows').innerHTML=list.map(row).join('');
  for(const el of $('#rows').children)recalc(el.dataset.sku,el);
  $('#noresult').hidden=!!list.length;
  updateBar();
}
function load(snapshot){
  data=snapshot;
  selected.clear();dirty.clear();invalid.clear();draft.clear();initial.clear();products.clear();
  for(const p of data.products){
    const rules=data.overrides[p.id]||engine.defaults(p);
    products.set(p.id,p);initial.set(p.id,rules);draft.set(p.id,edit(rules));
  }
  $('#badge').textContent=data.demoPrices?'Демонстрационные цены':'Все дизайнеры';
  render();
}
function localData(){
  const saved=JSON.parse(localStorage.getItem(storageKey)||'null');
  return {...window.preview,manager:{name:'Демо'},history:[],overrides:{},revision:0,...saved};
}
async function request(path,body){
  const response=await fetch('/api/admin/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
  const value=await response.json();
  if(!response.ok)throw Error(value.error||'Ошибка сервера.');
  return value;
}
async function init(){
  const token=new URLSearchParams(location.hash.slice(1)).get('access');
  if(!offline&&token){
    history.replaceState(null,'',location.pathname);
    await request('login',{token});
  }
  const snapshot=offline?localData():await request('rates');
  for(const name of new Set(snapshot.products.map(p=>p.category)))$('#category').add(new Option(name,name));
  load(snapshot);
  $('#gate').hidden=true;
  $('main').hidden=false;
  $('.toplinks').hidden=false;
  $('#logout').hidden=offline;
}
$('#query').oninput=$('#category').onchange=render;
$('#clear').onclick=()=>{$('#query').value=$('#category').value='';render()};
$('#all').onchange=e=>{
  for(const p of shown())if(e.target.checked)selected.add(p.id);else selected.delete(p.id);
  render();
};
$('#rows').oninput=e=>{
  const field=e.target,el=field.closest('[data-sku]'),id=el.dataset.sku;
  if(field.classList.contains('choose')){
    if(field.checked)selected.add(id);else selected.delete(id);
  }else if(field.dataset.field)draft.get(id)[field.dataset.field].text=field.value;
  else if(field.dataset.unit){
    const key=field.dataset.unit;
    const d=draft.get(id);
    // Введённое число сохраняется при переключении единиц.
    d[key].unit=field.value;
  }
  recalc(id,el);updateBar();
};
$('#rows').onclick=e=>{
  if(!e.target.closest('.retire'))return;
  const id=e.target.closest('[data-sku]').dataset.sku;
  draft.set(id,edit(initial.get(id)));render();
};
$('#cancel').onclick=()=>load(data);
function openDialog(title,html){
  modal.innerHTML='<div class="panel"><div class="head"><h2 id="dialogTitle">'+title+'</h2><button class="round" id="dismiss" aria-label="Закрыть"><svg viewBox="0 0 24 24"><path d="m6 6 12 12M6 18 18 6"/></svg></button></div>'+html+'</div>';
  $('#dismiss').onclick=()=>modal.close();
  modal.showModal();modal.scrollTop=0;
}
modal.onclick=e=>{if(e.target===modal&&!busy)modal.close()};
modal.oncancel=e=>{if(busy)e.preventDefault()};
$('#bulk').onclick=()=>{
  const ids=selected.size?[...selected]:shown().map(p=>p.id);
  const hidden=ids.filter(id=>!shown().some(p=>p.id===id)).length;
  openDialog('Изменить группу','<p>'+(selected.size?'Выбрано товаров':'Все товары по фильтру')+' · '+ids.length+(hidden?' (скрыто фильтром '+hidden+')':'')+'. Измените одно или оба поля.</p>'+
    ['discount','reward'].map((k,i)=>'<div id="bulk-'+k+'"><label class="inline"><input type="checkbox" checked>'+(i?'Вознаграждение дизайнеру':'Скидка клиенту')+'</label>'+box(k,{unit:i?'rub':'pct',text:''},'для группы')+'</div>').join('')+
    '<div id="bulkError" class="error" role="alert"></div><button id="applyGroup" class="primary full">Применить к товарам · '+ids.length+'</button>');
  for(const el of modal.querySelectorAll('input[type=checkbox]')){
    el.onchange=()=>el.closest('div').querySelectorAll('.inputbox input,select').forEach(x=>x.disabled=!el.checked);
  }
  $('#applyGroup').onclick=()=>{
    try{
      const change={};
      for(const k of ['discount','reward']){
        const field=$('#bulk-'+k);
        if(field.querySelector('[type=checkbox]').checked){
          const value={unit:field.querySelector('select').value,text:field.querySelector('[data-field]').value};
          parse(value);change[k]=value;
        }
      }
      if(!Object.keys(change).length)throw Error('Выберите поле для изменения.');
      const next=new Map();
      for(const id of ids){
        const d={...draft.get(id),...structuredClone(change)};
        try{engine.calculate(products.get(id),{discount:parse(d.discount),reward:parse(d.reward)})}
        catch(e){throw Error(id+' · '+e.message)}
        next.set(id,d);
      }
      for(const [id,d] of next){draft.set(id,d);recalc(id)}
      selected.clear();modal.close();render();
    }catch(e){$('#bulkError').textContent=e.message}
  };
};
function valueLabel(r){
  return r.unit==='pct'?String(r.value/100).replace('.',',')+'%':cash(r.value);
}
function changeLine(c){
  const p=products.get(c.id);
  const values=engine.calculate({retail:c.retail},c.after);
  const changes=['discount','reward'].filter(k=>diff(c.before[k],c.after[k])).map(k=>
    '<span>'+(k==='discount'?'Скидка':'Дизайнеру')+' · '+valueLabel(c.before[k])+' → '+valueLabel(c.after[k])+'</span>').join('');
  return '<div class="change"><b>'+esc(p?.name||'Товар')+'</b> <small>'+esc(c.id)+'</small>'+changes+'<span>Цена для клиента '+cash(values.price)+' · К выплате '+cash(values.reward)+'</span></div>';
}
$('#history').onclick=()=>{
  openDialog('История изменений','<div id="historyList">'+(data.history.length?data.history.map(h=>'<article><div class="history-head"><b>'+esc(h.name)+'</b><span>'+stamp(h.created)+'</span></div>'+h.changes.map(changeLine).join('')+'</article>').join(''):'<p>Здесь появятся сохранённые изменения.</p>')+'</div>');
};
$('#save').onclick=()=>{
  if(!dirty.size||invalid.size||busy)return;
  const changes=[...dirty].map(id=>({id,retail:products.get(id).retail,before:initial.get(id),after:rulesFor(id)}));
  openDialog('Проверить изменения','<p>Товаров с новыми условиями · '+changes.length+'. '+(offline?'Изменения сохранятся в этой демоверсии.':'Условия действуют для всех дизайнеров.')+' Оформленные заказы сохранят прежние суммы.</p><div id="historyList">'+changes.map(changeLine).join('')+'</div><div class="error" role="alert" id="saveError"></div><button id="confirm" class="primary full">Подтвердить и сохранить</button>');
  $('#confirm').onclick=async()=>{
    if(busy)return;
    busy=true;$('#confirm').disabled=$('#dismiss').disabled=true;
    try{
      const map=Object.fromEntries(changes.map(c=>[c.id,c.after]));
      if(offline){
        const latest=localData();
        if(latest.revision!==data.revision)throw Error('Условия уже изменились. Обновите страницу.');
        const snapshot={revision:data.revision+1,overrides:{...data.overrides,...map},history:[{name:data.manager.name,created:Date.now(),changes},...data.history].slice(0,50)};
        localStorage.setItem(storageKey,JSON.stringify(snapshot));
        load({...data,...snapshot});
      }else load(await request('rates',{changes:map,revision:data.revision}));
      modal.close();status('Условия сохранены · '+stamp(Date.now()),'saved');
    }catch(e){$('#saveError').textContent=e.message;$('#confirm').disabled=$('#dismiss').disabled=false}
    finally{busy=false;updateBar();if(!dirty.size)status('Условия сохранены · '+stamp(Date.now()),'saved')}
  };
};
$('#preview').onclick=()=>{
  if(dirty.size){status('Сохраните или отмените правки перед просмотром.','error');return}
  if(offline){location.hash='designer'}
  else window.open('/preview','_blank','noopener');
};
$('#logout').onclick=async()=>{
  if(dirty.size&&!confirm('Выйти без сохранения изменений?'))return;
  await request('logout',{});dirty.clear();location.reload();
};
window.addEventListener('beforeunload',e=>{if(dirty.size){e.preventDefault();e.returnValue=''}});
window.addEventListener('hashchange',()=>{if(!offline&&location.hash.startsWith('#access='))location.reload()});
init().catch(e=>{$('#gate').textContent=e.message});
