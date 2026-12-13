import http from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {createHash,randomBytes} from 'node:crypto';
import {readFileSync,mkdirSync,existsSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import './pricing.js';
const pricing=globalThis.WellioPricing;
const root=dirname(fileURLToPath(import.meta.url));
const dir=process.env.WELLIO_DATA||join(root,'data');
mkdirSync(dir,{recursive:true});
const db=new DatabaseSync(join(dir,'wellio.sqlite'));
db.exec(`PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS managers(id INTEGER PRIMARY KEY,name TEXT NOT NULL,token TEXT UNIQUE);
CREATE TABLE IF NOT EXISTS admin_sessions(hash TEXT PRIMARY KEY,manager INTEGER,expires INTEGER);
CREATE TABLE IF NOT EXISTS rates(sku TEXT PRIMARY KEY,settings TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS revisions(id INTEGER PRIMARY KEY,manager INTEGER,created INTEGER,changes TEXT);
CREATE TABLE IF NOT EXISTS partners(id INTEGER PRIMARY KEY,name TEXT NOT NULL,token TEXT UNIQUE,enabled INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,partner INTEGER,expires INTEGER);
CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY,partner INTEGER,project TEXT,phone TEXT,note TEXT,created INTEGER,status TEXT,items TEXT,demo INTEGER);`);
const port=Number(process.env.PORT||4180);
const origin=new URL(process.env.WELLIO_URL||'http://127.0.0.1:'+port).origin;
const digest=s=>createHash('sha256').update(s).digest('hex');
const secret=()=>randomBytes(32).toString('hex');
const run=(q,...p)=>db.prepare(q).run(...p);
const get=(q,...p)=>db.prepare(q).get(...p);
const all=(q,...p)=>db.prepare(q).all(...p);
const [cmd='serve',arg,value]=process.argv.slice(2);
const states={new:['processing','sold','cancelled'],processing:['sold','cancelled'],sold:['paid'],paid:[],cancelled:[]};
function catalog(){
  const data=JSON.parse(readFileSync(join(root,'catalog.json'),'utf8'));
  const ids=new Set();
  if(typeof data.demoPrices!=='boolean'||!data.products.length)throw Error('Проверьте каталог');
  for(const p of data.products){
    if(ids.has(p.id)||!/^[A-Z0-9-]+$/.test(p.id)||![p.price,p.reward,p.retail].every(v=>Number.isSafeInteger(v)&&v>=0&&v<1e9)||p.price>p.retail||p.images.some(x=>!existsSync(join(root,'assets',x+'.webp'))))throw Error('Проверьте '+p.id);
    ids.add(p.id);
  }
  return data;
}
function rates(){
  return Object.fromEntries(all('SELECT * FROM rates').map(r=>[r.sku,JSON.parse(r.settings)]));
}
function adminData(manager){
  const data=catalog(),overrides=rates();
  const history=all('SELECT r.id,r.created,r.changes,m.name FROM revisions r JOIN managers m ON r.manager=m.id ORDER BY r.id DESC LIMIT 50')
    .map(row=>({...row,changes:JSON.parse(row.changes)}));
  const revision=digest(JSON.stringify([data,history[0]?.id||0]));
  return {...data,overrides,revision,history,manager};
}
function storeRates(manager,data){
  db.exec('BEGIN IMMEDIATE');
  try{
    const snapshot=adminData(manager);
    if(snapshot.revision!==data.revision)throw Error('Условия уже изменились. Обновите страницу и повторите правки.');
    const entries=Object.entries(data.changes||{});
    if(!entries.length)throw Error('Нет изменений.');
    const changes=[];
    for(const [id,rules] of entries){
      const p=snapshot.products.find(x=>x.id===id);
      if(!p)throw Error('Товар отсутствует в каталоге.');
      const before=snapshot.overrides[id]||pricing.defaults(p);
      const after=rules===null?pricing.defaults(p):rules;
      pricing.calculate(p,after);
      const clean=({unit,value})=>({unit,value});
      const next={discount:clean(after.discount),reward:clean(after.reward)};
      changes.push({id,retail:p.retail,before,after:next});
      if(rules===null)run('DELETE FROM rates WHERE sku=?',id);
      else run('INSERT OR REPLACE INTO rates VALUES (?,?)',id,JSON.stringify(next));
    }
    run('INSERT INTO revisions(manager,created,changes) VALUES (?,?,?)',manager.id,Date.now(),JSON.stringify(changes));
    db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e}
}
function invite(id){
  const token=secret();
  const result=run('UPDATE partners SET token=?,enabled=1 WHERE id=?',digest(token),id);
  if(!result.changes)throw Error('Партнёр не найден');
  run('DELETE FROM sessions WHERE partner=?',id);
  console.log(origin+'/#access='+token);
}
if(cmd==='admin'&&arg?.trim()){
  const token=secret();
  run('INSERT INTO managers(name,token) VALUES (?,?)',arg.trim(),digest(token));
  console.log(origin+'/admin#access='+token);
}else if(cmd==='admins')console.table(all('SELECT id,name,token IS NOT NULL AS enabled FROM managers'));
else if(cmd==='admin-revoke'&&arg){
  run('UPDATE managers SET token=NULL WHERE id=?',arg);
  run('DELETE FROM admin_sessions WHERE manager=?',arg);
}else if(cmd==='invite'&&arg?.trim()){
  invite(run('INSERT INTO partners(name) VALUES (?)',arg.trim()).lastInsertRowid);
}else if(cmd==='renew'&&arg)invite(arg);
else if(cmd==='revoke'&&arg){
  run('UPDATE partners SET enabled=0,token=NULL WHERE id=?',arg);
  run('DELETE FROM sessions WHERE partner=?',arg);
}else if(cmd==='partners')console.table(all('SELECT id,name,enabled FROM partners'));
else if(cmd==='orders'){
  const rows=all('SELECT o.*,p.name FROM orders o JOIN partners p ON o.partner=p.id ORDER BY o.id DESC');
  console.log(JSON.stringify(rows.map(o=>({...o,created:new Date(o.created),items:JSON.parse(o.items).map(({id,qty,price,reward})=>({id,qty,price,reward}))})),null,2));
}else if(cmd==='status'){
  const row=get('SELECT status FROM orders WHERE id=?',arg);
  if(!row||!states[row.status].includes(value))throw Error('Проверьте номер заказа и переход статуса');
  run('UPDATE orders SET status=? WHERE id=? AND status=?',value,arg,row.status);
  console.log('OK');
}else if(cmd==='serve'){
  catalog();
  http.createServer(serve).listen(port,'127.0.0.1',()=>console.log('Wellio B2B '+origin));
}else throw Error('Команды: serve, invite "Имя", partners, renew ID, revoke ID, orders, status ID СТАТУС');
async function serve(req,res){
  const send=(code,obj)=>{
    res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'});
    res.end(JSON.stringify(obj));
  };
  const error=(code,error)=>send(code,{error});
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  res.setHeader('Referrer-Policy','no-referrer');
  try{
    const url=new URL(req.url,origin).pathname;
    if(req.method==='GET'&&url==='/landing'){
      res.writeHead(302,{Location:'/landing/'});res.end();return;
    }
    if(req.method==='GET'&&/^\/landing\/(?:style\.css|app\.js|assets\/[a-z0-9-]+\.(?:svg|webp|woff2|mp4))?$/.test(url)){
      const file=url.slice('/landing/'.length)||'index.html';
      const path=join(root,'..','wellio-designers',file);
      if(!existsSync(path))return error(404,'Файл лендинга не найден');
      const mime={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',webp:'image/webp',svg:'image/svg+xml',woff2:'font/woff2',mp4:'video/mp4'};
      const body=file==='index.html'?readFileSync(path,'utf8').replaceAll('../Wellio-Admin.html#designer','/').replaceAll('../Wellio-Admin.html#admin','/admin'):readFileSync(path);
      res.writeHead(200,{'Content-Type':mime[file.split('.').pop()]});
      res.end(body);return;
    }
    if(req.method==='GET'&&(['/', '/preview','/admin','/admin.css','/admin.js','/pricing.js','/app.js','/style.css'].includes(url)||/^\/assets\/[a-z0-9-]+\.(svg|webp|woff2)$/.test(url))){
      const file=url==='/'||url==='/preview'?'index.html':url==='/admin'?'admin.html':url.slice(1);
      const mime={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',webp:'image/webp',svg:'image/svg+xml',woff2:'font/woff2'};
      if(!existsSync(join(root,file)))return error(404,'Файл не найден');
      res.writeHead(200,{'Content-Type':mime[file.split('.').pop()]});
      if(file.endsWith('.html')&&existsSync(join(root,'..','wellio-designers','index.html'))){
        res.end(readFileSync(join(root,file),'utf8').replace('<body>','<body><a class="landing-return" href="/landing/">← Партнёрская программа Wellio</a>'));
      }else res.end(readFileSync(join(root,file)));
      return;
    }
    const session=digest(req.headers.cookie?.match(/(?:^|; *)wellio=([a-f0-9]{64})/)?.[1]||'');
    const adminHash=digest(req.headers.cookie?.match(/(?:^|; *)wellio_manager=([a-f0-9]{64})/)?.[1]||'');
    const adminCookie=(val,age)=>res.setHeader('Set-Cookie','wellio_manager='+val+'; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age='+age+(origin.startsWith('https:')?'; Secure':''));
    const cookie=(val,age)=>res.setHeader('Set-Cookie','wellio='+val+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+age+(origin.startsWith('https:')?'; Secure':''));
    let data;
    if(req.method==='POST'){
      if(req.headers.origin!==origin||!req.headers['content-type']?.startsWith('application/json'))return error(403,'Недопустимый запрос');
      const chunks=[];let size=0;
      for await(const buf of req){size+=buf.length;if(size>32768)return error(413,'Слишком большой запрос');chunks.push(buf)}
      try{data=JSON.parse(Buffer.concat(chunks).toString())}catch{return error(400,'Проверьте данные')}
      if(!data||typeof data!=='object')return error(400,'Проверьте данные');
      if(url==='/api/admin/login'){
        const m=get('SELECT id FROM managers WHERE token=?',digest(String(data.token)));
        if(!m)return error(401,'Ссылка администратора недействительна.');
        const token=secret(),age=28800;
        run('DELETE FROM admin_sessions WHERE expires<? OR hash=?',Date.now(),adminHash);
        run('INSERT INTO admin_sessions VALUES (?,?,?)',digest(token),m.id,Date.now()+age*1000);
        adminCookie(token,age);
        return send(200,{ok:true});
      }
      if(url==='/api/admin/logout'){
        run('DELETE FROM admin_sessions WHERE hash=?',adminHash);
        adminCookie('',0);return send(200,{ok:true});
      }
      if(url==='/api/login'){
        const partner=get('SELECT id FROM partners WHERE token=? AND enabled=1',digest(String(data.token)));
        if(!partner)return error(401,'Ссылка недействительна. Запросите новую ссылку у Wellio.');
        const key=secret(),age=604800;
        run('DELETE FROM sessions WHERE expires<? OR hash=?',Date.now(),session);
        run('INSERT INTO sessions VALUES (?,?,?)',digest(key),partner.id,Date.now()+age*1000);
        cookie(key,age);
        return send(200,{ok:true});
      }
      if(url==='/api/logout'){run('DELETE FROM sessions WHERE hash=?',session);cookie('',0);return send(200,{ok:true})}
    }
    if(url.startsWith('/api/admin/')){
      const manager=get('SELECT m.id,m.name FROM managers m JOIN admin_sessions s ON m.id=s.manager WHERE s.hash=? AND s.expires>? AND m.token IS NOT NULL',adminHash,Date.now());
      if(!manager)return error(403,'Для входа нужна персональная ссылка администратора.');
      if(req.method==='GET'&&url==='/api/admin/preview'){
        const {products,demoPrices}=catalog();
        return send(200,{user:{name:manager.name,id:'preview-'+manager.id},products:pricing.apply(products,rates()),demoPrices,orders:[]});
      }
      if(url!=='/api/admin/rates'||!['GET','POST'].includes(req.method))return error(404,'Страница не найдена');
      if(req.method==='POST'){
        try{storeRates(manager,data)}catch(e){return error(409,e.code?'Не удалось сохранить изменения. Повторите попытку.':e.message)}
      }
      return send(200,adminData(manager));
    }
    const user=get('SELECT p.id,p.name FROM partners p JOIN sessions s ON p.id=s.partner WHERE s.hash=? AND s.expires>? AND p.enabled=1',session,Date.now());
    if(!user)return error(401,'Откройте персональную ссылку, которую вам выдали в Wellio.');
    const {products:base,demoPrices}=catalog();
    const products=pricing.apply(base,rates());
    if(req.method==='GET'&&url==='/api/portal'){
      const orders=all('SELECT id,project,created,status,items,demo FROM orders WHERE partner=? ORDER BY id DESC',user.id).map(o=>({...o,items:JSON.parse(o.items)}));
      return send(200,{user,products,demoPrices,orders});
    }
    if(req.method==='POST'&&url==='/api/orders'){
      const {items,phone,project,note}=data;
      if(typeof project!=='string'||!project.trim()||project.length>80||typeof note!=='string'||note.length>500||typeof phone!=='string'||!/^\+7\d{10}$/.test(phone)||!Array.isArray(items)||items.length<1||items.length>products.length)return error(400,'Проверьте название проекта, телефон и состав заказа.');
      const list=[];
      for(const row of items){
        const p=products.find(x=>x.id===row?.id);
        if(!p||!Number.isInteger(row.qty)||row.qty<1||row.qty>99||list.some(i=>i.id===row.id))return error(400,'Проверьте состав заказа.');
        if(['price','retail','reward'].some(k=>row[k]!==p[k]))return error(409,'Цены изменились. Обновите страницу и проверьте заказ.');
        list.push({...p,qty:row.qty});
      }
      const created=Date.now();
      const id=run('INSERT INTO orders(partner,project,phone,note,created,status,items,demo) VALUES(?,?,?,?,?,?,?,?)',user.id,project.trim(),phone,note,created,'new',JSON.stringify(list),Number(demoPrices)).lastInsertRowid;
      return send(201,{id,project:project.trim(),created,status:'new',items:list,demo:demoPrices});
    }
    error(404,'Страница не найдена');
  }catch{if(!res.headersSent)error(500,'Не удалось обработать запрос.');else res.end()}
}
