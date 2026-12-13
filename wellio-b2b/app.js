'use strict';
const $ = s => document.querySelector(s);
const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon = name => '<svg aria-hidden="true"><use href="#'+name+'"/></svg>';
const money = v => v.toLocaleString('ru-RU')+' ₽';
const date = v => new Date(v).toLocaleDateString('ru-RU');
const norm = v => String(v).toLowerCase().replace(/[авекмнорстух]/g,c=>'abekmhopctyx'['авекмнорстух'.indexOf(c)]).replace(/[^a-zа-яё0-9]/g,'');
const offline = !!window.preview;
const adminView = !offline && location.pathname==='/preview';
const photo = id => window.pictures?.[id] || 'assets/'+id+'.webp';
const cats = {'Все категории':'grid','Стиральные машины':'wash','Сушильные машины':'dryer','Посудомоечные машины':'dish','Холодильники':'fridge','Духовые шкафы':'oven','Варочные панели':'hob','Вытяжки':'hood','Мини-печи':'mini'};
const labels = {catalog:'Каталог техники',favorites:'Избранное',orders:'Мои заказы'};
const modal = $('#modal');
let items, demo, user, key, orders, bag, fav, projectName, timer;
let page='catalog', cat='Все категории', client=false, opened=null, img=0, submitting=false;
const find = id => items.find(p=>p.id===id);
const lines = () => items.filter(p=>bag[p.id]).map(p=>({...p,qty:bag[p.id]}));
const sum = (list,k) => list.reduce((s,p)=>s+(k?p[k]:1)*p.qty,0);
const btn = (act,title,cls='primary',id='')=>'<button type="button" class="'+cls+'" data-action="'+act+'" data-id="'+id+'">'+title+'</button>';
const notice = () => demo ? (client?'Цены приведены для примера':'Демо · цены и вознаграждения условные') : '';
const statusNames={draft:'Сохранён на устройстве',new:'Передан в Wellio',processing:'В работе',sold:'Продажа подтверждена',paid:'Выплачено',cancelled:'Отменён'};
function toast(str){
  $('#toast').textContent=str; clearTimeout(timer);
  timer=setTimeout(()=>$('#toast').textContent='',2400);
}
function save(){
  try {localStorage.setItem(key,JSON.stringify({bag,fav,projectName,orders:offline?orders:undefined}));return true}
  catch {toast('Браузер не разрешил сохранение.');return false}
}
async function request(path,data){
  const res=await fetch('/api/'+path,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{cache:'no-store'});
  const obj=await res.json();
  if(!res.ok) throw Error(obj.error||'Сервис временно недоступен.');
  return obj;
}
async function init(){
  let data;
  if(offline) data=window.preview;
  else if(adminView)data=await request('admin/preview');
  else{
    const token=new URLSearchParams(location.hash.slice(1)).get('access');
    if(token){history.replaceState(null,'',location.pathname);await request('login',{token})}
    data=await request('portal');
  }
  user=data.user;items=data.products;demo=data.demoPrices;
  if(adminView||offline&&window.WellioPricing){
    const back=document.createElement('button');
    back.className='link private';
    back.textContent='Управление условиями';
    back.onclick=()=>{
      if(offline){location.hash='admin'}
      else location.assign('/admin');
    };
    $('#demo').after(back);
  }
  key='wellio-b2b-1-'+user.id;
  let cache={};
  try{cache=JSON.parse(localStorage.getItem(key))||{}}catch{}
  bag={};fav=[];projectName=cache.projectName||'';
  for(const p of items){
    const q=cache.bag?.[p.id];
    if(Number.isInteger(q)&&q>0&&q<100)bag[p.id]=q;
    if(cache.fav?.includes(p.id))fav.push(p.id);
  }
  orders=offline?(cache.orders||[]):data.orders;
  $('#gate').hidden=true;$('main').hidden=false;
  render();
}
function heart(p){
  const on=fav.includes(p.id);
  return '<button class="like round '+(on?'chosen':'')+'" data-action="fav" data-id="'+p.id+'" aria-pressed="'+on+'" aria-label="'+(on?'Убрать из избранного':'В избранное')+' '+p.id+'">'+icon('heart')+'</button>';
}
function step(p,large=false){
  return bag[p.id]?'<div class="step"><button aria-label="Уменьшить количество '+p.id+'" data-id="'+p.id+'" data-action="less">'+icon('minus')+'</button><span>'+bag[p.id]+'</span><button aria-label="Увеличить количество '+p.id+'" data-id="'+p.id+'" data-action="add" '+(bag[p.id]>=99?'disabled':'')+'>'+icon('plus')+'</button></div>':
    '<button aria-label="Добавить в проект '+p.id+'" title="Добавить в проект" class="'+(large?'primary':'add')+'" data-action="add" data-id="'+p.id+'">'+icon('plus')+(large?'В проект':'')+'</button>';
}
function price(p,large=false){
  return '<div class="row"><div><div class="price" aria-label="Цена для клиента и розничная цена"><strong title="Для клиента">'+money(p.price)+'</strong><del title="В розницу">'+money(p.retail)+'</del></div>'+
    (client?'':'<div class="reward">'+icon('coins')+'Вам '+money(p.reward)+'</div>')+'</div>'+step(p,large)+'</div>';
}
function card(p){
  return '<article class="card"><button class="cover" data-action="view" data-id="'+p.id+'"><img src="'+photo(p.images[0])+'" alt="'+p.name+' Wellio '+p.id+'"></button>'+heart(p)+
  '<div class="info"><h3>'+btn('view',p.name,'',p.id)+'</h3><div class="model">'+p.id+'</div><div class="desc">'+p.summary+'</div>'+price(p)+'</div></article>';
}
function empty(h,t,action='catalog',label='В каталог'){
  return '<div class="empty"><h2>'+h+'</h2><p>'+t+'</p>'+btn(action,label)+'</div>';
}
function render(){
  document.body.classList.toggle('client',client);
  $('#mode').setAttribute('aria-checked',client);
  $('#total').textContent=sum(lines());
  $('#favnum').textContent=fav.length||'';
  $('#demo').textContent=notice();
  $('#heading').textContent=labels[page];
  document.title=labels[page]+' · Wellio B2B';
  document.querySelectorAll('nav button').forEach(el=>el.classList.toggle('active',el.dataset.page===page));
  $('#catalog').hidden=page==='orders';
  $('#orders').hidden=page!=='orders';
  $('#sort option[value="reward"]').hidden=client;
  if(page==='orders'){renderOrders();return}
  $('#orders').replaceChildren();
  const source=items.filter(p=>page==='catalog'||fav.includes(p.id));
  const q=$('#query').value.trim().split(/\s+/).map(norm);
  const min=Number($('#min').value),max=$('#max').value===''?Infinity:Number($('#max').value);
  const filtered=source.filter(p=>{
    const text=norm([p.name,p.category,'Wellio',p.id,p.summary,...Object.values(p.specs)].join(' '));
    return p.price>=min&&p.price<=max&&q.every(word=>text.includes(word));
  });
  $('#categories').innerHTML=Object.entries(cats).map(([name,sym])=>{
    const n=filtered.filter(p=>sym==='grid'||p.category===name).length;
    return '<button class="'+(cat===name?'active':'')+'" data-cat="'+name+'">'+icon(sym)+name+'<small>'+n+'</small></button>';
  }).join('');
  const list=filtered.filter(p=>cats[cat]==='grid'||p.category===cat);
  const sort=$('#sort').value;
  if(sort!=='default')list.sort((a,b)=>sort==='low'?a.price-b.price:sort==='high'?b.price-a.price:b.reward-a.reward);
  $('#count').textContent=list.length;
  $('#apply').textContent='Показать · '+list.length;
  $('#reset').hidden=!(q.some(Boolean)||min||max!==Infinity||cat!=='Все категории'||sort!=='default');
  $('#cards').innerHTML=list.length?list.map(card).join(''):page==='favorites'&&!fav.length?empty('В избранном пока пусто','Нажмите на сердце на фотографии, чтобы сохранить технику.'):empty('Ничего не найдено','Попробуйте другую модель или измените фильтры.','reset','Сбросить фильтры');
}
function reset(){
  cat='Все категории';
  for(const name of ['#query','#min','#max'])$(name).value='';
  $('#sort').value='default';
}
function navigate(to){
  if(client&&to==='orders')return;
  modal.close();$('#filters').classList.remove('open');
  page=to;reset();render();window.scrollTo(0,0);
  if(!offline&&page==='orders'&&!adminView)request('portal').then(data=>{orders=data.orders;render()}).catch(e=>toast(e.message));
}
function show(title,html,keep=false){
  const pos=keep?modal.scrollTop:0;
  modal.innerHTML='<div class="panel"><div class="head"><h2 id="modalTitle">'+title+'</h2><button class="round" data-action="close" aria-label="Закрыть">'+icon('close')+'</button></div>'+html+'</div>';
  modal.setAttribute('aria-labelledby','modalTitle');
  if(!modal.open)modal.showModal();
  modal.scrollTop=pos;
}
function details(p,keep=false){
  opened=p.id;
  const tabs=p.images.length>1?'<div class="tabs">'+p.images.map((_,i)=>'<button data-img="'+i+'" aria-label="Фото '+(i+1)+'" class="'+(img===i?'active':'')+'"></button>').join('')+'</div>':'';
  show(p.name,'<div class="picture" id="picture"><img src="'+photo(p.images[img])+'" alt="'+p.name+'">'+heart(p)+tabs+'</div><h2>Wellio '+p.id+'</h2><p>'+p.description+'</p><dl>'+Object.entries(p.specs).map(([k,v])=>'<div><dt>'+k+'</dt><dd>'+v+'</dd></div>').join('')+'</dl><div class="links"><a href="'+p.url+'" target="_blank" rel="noopener">На сайте Wellio '+icon('arrow')+'</a>'+(p.shop?'<a href="'+p.shop+'" rel="noopener" target="_blank">На 05.ru '+icon('arrow')+'</a>':'')+'</div><small class="caption">'+notice()+'</small>'+price(p,true)+(bag[p.id]?btn('project','Перейти к проекту','primary full'):'') ,keep);
}
function rows(list,edit=false){
  return list.map(p=>{
    const breakdown=edit?'<div class="line-terms">'+
      '<span>Скидка клиенту <b>'+money((p.retail-p.price)*p.qty)+'</b></span>'+
      (client?'':'<span class="line-fee">Вознаграждение <b>'+money(p.reward*p.qty)+'</b></span>')+
      '</div>':'';
    return '<div class="line'+(edit?' project-item':'')+'"><img src="'+photo(p.images[0])+'" alt=""><div><b>'+p.name+'</b><small>Wellio '+p.id+'</small>'+p.qty+' × '+money(p.price)+' · '+money(p.price*p.qty)+'</div>'+(edit?step(p):'')+breakdown+'</div>';
  }).join('');
}
function totals(list,publicOnly=false){
  return '<div class="total">Итого для клиента <span>'+money(sum(list,'price'))+'</span></div><div class="caption">Экономия '+money(sum(list,'retail')-sum(list,'price'))+' от розничной цены</div>'+((client||publicOnly)?'':'<div class="reward">'+icon('coins')+'Ваше вознаграждение · '+money(sum(list,'reward'))+'</div>');
}
function project(keep=false){
  opened='project';
  const list=lines();
  show('Мой проект',list.length?'<span class="caption">'+notice()+'</span><label class="field">Название проекта<input id="projectName" maxlength="80" placeholder="Например, квартира в Каспийске" value="'+esc(projectName)+'"></label>'+rows(list,true)+totals(list)+btn('print','Предложение клиенту · PDF','secondary full')+(client?'':btn('checkout','Оформить заказ','primary full'))+btn('close','Продолжить подбор','link full'):empty('Проект пуст','Добавьте технику кнопкой «+» в каталоге.'),keep);
  if(adminView)modal.querySelector('[data-action=checkout]')?.remove();
}
function printQuote(){
  $('#print').innerHTML='<img src="'+$('.brand img').src+'" alt="Wellio"><h1>'+esc(projectName.trim()||'Подборка техники')+'</h1><p>'+date(Date.now())+(demo?' · Цены приведены для примера':'')+'</p>'+rows(lines())+totals(lines(),true);
  modal.close();
  window.print();
  project();
}
function checkout(){
  if(!lines().length||client||adminView)return;
  opened='checkout';
  show('Оформление заказа','<form id="checkout"><label class="field">Проект<input name="project" maxlength="80" required pattern=".*\\S.*" value="'+esc(projectName)+'" placeholder="Название объекта"></label><label class="field">Телефон для связи<input type="tel" name="phone" required maxlength="22" placeholder="+7 (___) ___-__-__"></label><label class="field">Комментарий<textarea name="note" rows="2" maxlength="500" placeholder="Город, сроки, пожелания"></textarea></label>'+totals(lines())+'<p class="caption">'+(offline?'Демоверсия. Заказ сохранится только в этом браузере. Используйте тестовый номер.':demo?'Тестовый заказ с условными ценами попадёт в базу этого портала.':'Команда Wellio получит заявку на заказ для подтверждения.')+'</p><div id="error" role="alert"></div><button class="primary full" type="submit">'+(offline?'Сохранить демозаказ':'Передать заказ')+'</button>'+btn('project','Назад к проекту','link full')+'</form>');
}
modal.onsubmit=async e=>{
  e.preventDefault();
  if(submitting||client||e.target.id!=='checkout')return;
  const data=Object.fromEntries(new FormData(e.target));
  const digits=data.phone.replace(/\D/g,'');
  if(!/^(?:7|8)?\d{10}$/.test(digits)||!/^\+?[\d\s()–-]+$/.test(data.phone.trim())){$('#error').textContent='Укажите российский номер телефона.';return}
  submitting=true;
  const submit=e.target.querySelector('[type=submit]');
  submit.disabled=true;
  try{
    const order=offline?{id:orders.length+1,project:data.project,created:Date.now(),status:'draft',items:lines(),demo}:await request('orders',{...data,phone:'+7'+digits.slice(-10),items:lines().map(p=>({id:p.id,qty:p.qty,price:p.price,reward:p.reward,retail:p.retail}))});
    orders.unshift(order);
    const previous=bag;bag={};projectName='';
    if(!save()&&offline){bag=previous;orders.shift();throw Error('Разрешите сохранение данных в браузере.')}
    navigate('orders');toast(offline?'Демозаказ сохранён':'Заказ передан');
  }catch(err){$('#error').textContent=err.message}finally{submitting=false;submit.disabled=false}
};
function renderOrders(){
  $('#count').textContent=orders.length;
  const earned=state=>money(orders.filter(o=>o.status===state).reduce((s,o)=>s+sum(o.items,'reward'),0));
  $('#orders').innerHTML='<div class="metrics"><div>Мои заказы<span>'+orders.length+'</span></div><div>Начислено к выплате<span>'+earned('sold')+'</span></div><div>Выплачено<span>'+earned('paid')+'</span></div></div>'+
    (orders.length?orders.map(o=>'<details><summary>№ '+o.id+' · '+esc(o.project)+' <span> / '+date(o.created)+'</span></summary><div class="order"><span class="tag">'+statusNames[o.status]+'</span>'+(o.demo?'Условные суммы':'')+'</div>'+rows(o.items)+totals(o.items)+'</details>').join(''):empty('Пока нет заказов','Соберите проект в каталоге и оформите заказ. Здесь появится история продаж.'));
}
function account(){
  opened='account';
  if(adminView){show('Вид дизайнера','<p>Предпросмотр сохранённых условий. Отправка заказов отключена.</p><a href="/admin">Управление условиями</a>');return}
  show('Личный кабинет','<h3>'+esc(user.name)+'</h3><p>'+(offline?'Автономная демоверсия. Избранное, проект и история демозаказов сохраняются в этом браузере.': 'Партнёр Wellio · доступ по персональной ссылке')+'</p>'+btn('orders','Заказы и вознаграждения','primary full')+btn('favorites','Избранное','secondary full')+(!offline?btn('logout','Выйти','link full'):''));
}
document.addEventListener('click',async e=>{
  if(submitting)return;
  const el=e.target.closest('button');
  if(!el){
    if(e.target===modal)modal.close();
    if(!$('#filters').contains(e.target))$('#filters').classList.remove('open');
    return;
  }
  const {action:a,id,page:to,cat:category,img:index}=el.dataset;
  if(to){navigate(to);return}
  if(category){cat=category;render();return}
  if(index!==undefined){img=Number(index);details(find(opened),true);return}
  if(el.id==='mode'){
    client=!client;
    if(client&&$('#sort').value==='reward')$('#sort').value='default';
    if(client&&page==='orders')navigate('catalog');else render();
    toast(client?'Режим клиента · вознаграждение скрыто':'Режим дизайнера');
    return;
  }
  switch(a){
    case 'view':img=0;details(find(id));break;
    case 'filters':$('#filters').classList.toggle('open');break;
    case 'reset':reset();render();break;
    case 'add':case 'less':case 'fav':
      if(a==='fav')fav=fav.includes(id)?fav.filter(x=>x!==id):[...fav,id];
      else{
        bag[id]=Math.min(99,(bag[id]||0)+(a==='add'?1:-1));
        if(bag[id]<=0)delete bag[id];
        if(bag[id]===1&&a==='add'&&!modal.open)toast('Добавлено в проект');
      }
      save();render();
      if(modal.open)opened==='project'?project(true):details(find(id),true);
      break;
    case 'project':project();break;
    case 'print':printQuote();break;
    case 'checkout':checkout();break;
    case 'close':modal.close();break;
    case 'account':account();break;
    case 'orders':case 'favorites':navigate(a);break;
    case 'logout':await request('logout',{});location.reload();break;
  }
});
document.addEventListener('keydown',e=>{if(e.key==='Escape')$('#filters').classList.remove('open')});
modal.oncancel=e=>{if(submitting)e.preventDefault()};
window.addEventListener('hashchange',()=>{if(!offline&&location.hash.startsWith('#access='))location.reload()});
document.addEventListener('input',e=>{
  if(['query','min','max','sort'].includes(e.target.id))render();
  if(e.target.id==='projectName'){projectName=e.target.value;save()}
});
init().catch(err=>{
  $('#gate').textContent=err.message||'Откройте персональную ссылку Wellio.';
  $('header').hidden=true;
});
