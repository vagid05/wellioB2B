"""Сборка автономной демонстрации Wellio и общего архива. Python 3.10+."""
import base64
import json
import re
import zipfile
from pathlib import Path

landing=Path(__file__).resolve().parent
root=landing.parent
portal=root/'wellio-b2b'

def read(folder,name):
    return (folder/name).read_text(encoding='utf8')

def asset(path):
    mime={'.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2','.mp4':'video/mp4'}
    return 'data:'+mime[path.suffix]+';base64,'+base64.b64encode(path.read_bytes()).decode('ascii')

def inline(folder,text):
    return re.sub(r'assets/[a-z0-9-]+\.(?:webp|svg|woff2|mp4)',lambda m:asset(folder/m[0]),text)

def template(folder,name):
    html=read(folder,name).split('<body>')[1].split('</body>')[0].split('<script')[0]
    return inline(folder,html).replace('../Wellio-Admin.html#','#')

def js_value(value):
    return json.dumps(value,ensure_ascii=False).replace('</','<\\/')

catalog=json.loads(read(portal,'catalog.json'))
catalog.update(user={'id':'demo','name':'Дизайнер · демодоступ'},demoPrices=True)
pictures={i:asset(portal/'assets'/(i+'.webp')) for p in catalog['products'] for i in p['images']}
head=read(landing,'index.html').split('<body>')[0]
head=head.replace('<link rel="stylesheet" href="style.css">','').replace('<script defer src="app.js"></script>','')
head=inline(landing,head.rstrip().replace('  \n','\n')).replace('</head>','<!--'+read(landing,'assets/inter-license.txt')+'-->\n</head>')
home=template(landing,'index.html')
back='<a class="landing-return" href="#top">← Партнёрская программа Wellio</a>'
admin=back+template(portal,'admin.html')
designer=back+template(portal,'index.html')
styles={'home':inline(landing,read(landing,'style.css')),'portal':inline(portal,read(portal,'style.css')),'admin':read(portal,'admin.css')}
page=head+'<body>\n'
for name,body in [('home',home),('admin',admin),('designer',designer)]:
    page+=f'<template id="view-{name}">{body}</template>\n'
page+='<script>'+read(portal,'pricing.js')+'</script><script>\n'
page+='const styles='+js_value(styles)+';\nwindow.preview='+js_value(catalog)+';\nwindow.pictures='+js_value(pictures)+';\n'
page+="""
const route=()=>['#designer','#admin'].includes(location.hash)?location.hash.slice(1):'home';
const current=route();
const sheet=document.createElement('style');
sheet.textContent=current==='home'?styles.home:styles.portal+(current==='admin'?styles.admin:'');
document.head.appendChild(sheet);
document.body.appendChild(document.getElementById('view-'+current).content.cloneNode(true));
if(current==='admin'){
  document.title='Скидки и вознаграждения · Wellio B2B';
  (function(){
"""+read(portal,'admin.js')+"""})();
}else{
  try {
    const saved=JSON.parse(localStorage.getItem('wellio-manager-conditions-v1')||'{}');
    window.preview.products=WellioPricing.apply(window.preview.products,saved.overrides||{});
  } catch(e) {console.warn(e.message)}
  if(current==='designer'){
    (function(){
"""+read(portal,'app.js')+"""})();
  }else{
    (function(){
"""+read(landing,'app.js')+"""
    const example=window.preview.products.find(p=>p.id==='WDH10349GX');
    if(example){
      Object.assign(demo,{retail:example.retail,client:example.price,fee:example.reward});
      calculate(0);
    }
    })();
  }
}
window.addEventListener('hashchange',()=>{if(current!==route())location.reload()});
</script></body></html>"""
(root/'Wellio.html').write_text(page,encoding='utf8')
with zipfile.ZipFile(root/'Wellio-source.zip','w',zipfile.ZIP_DEFLATED) as z:
    for folder in [portal,landing]:
        for f in [*(folder/'assets').glob('*'),*folder.glob('*')]:
            if f.is_file() and (f.parent.name=='assets' or f.name in ['index.html','app.js','style.css','catalog.json','server.mjs','README.md','admin.html','admin.js','admin.css','pricing.js','build.py']):
                z.write(f,f.relative_to(root))
    for f in ['Wellio.html','Wellio-Admin.html']:
        if (root/f).is_file():z.write(root/f,f)
with zipfile.ZipFile(root/'Wellio-source.zip') as z:assert z.testzip() is None
