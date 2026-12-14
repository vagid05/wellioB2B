"""Build only the public, browser-local Wellio demo for static hosting."""
import argparse
import json
from pathlib import Path
from shutil import copyfile

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--original-assets', action='store_true',
                    help='Copy the original WebP files without requiring Pillow.')
args = parser.parse_args()
if not args.original_assets:
    from PIL import Image

root = Path(__file__).resolve().parent
portal = root / 'wellio-b2b'
home = root / 'wellio-designers'
out = root / 'dist'
catalog = out / 'catalog'
admin = out / 'admin'
for folder in [out, catalog, admin]:
    folder.mkdir(parents=True, exist_ok=True)

def read(file):
    return file.read_text(encoding='utf-8')

def write(file, text):
    file.write_text(text, encoding='utf-8')

def assets(source, dest):
    dest.mkdir(exist_ok=True)
    for file in (source / 'assets').iterdir():
        if file.suffix in ('.woff2', '.txt', '.svg', '.mp4') or (
            args.original_assets and file.suffix == '.webp'
        ):
            copyfile(file, dest / file.name)
        elif file.suffix == '.webp':
            # Small first-load images for mobile connections.
            with Image.open(file) as photo:
                photo.thumbnail((880, 660), Image.Resampling.LANCZOS)
                for quality in (82, 70, 56, 42, 34):
                    photo.save(dest / file.name, quality=quality, method=5)
                    if (dest / file.name).stat().st_size <= 13000:
                        break
                    photo.thumbnail((int(photo.width*.86), int(photo.height*.86)), Image.Resampling.LANCZOS)

assets(home, out / 'assets')
assets(portal, catalog / 'assets')
data = json.loads(read(portal / 'catalog.json'))
if data.get('demoPrices') is not True:
    raise ValueError('Public build requires demoPrices=true in catalog.json')
data.update(user={'id':'demo','name':'Дизайнер · демодоступ'},demoPrices=True)
demo_logic=""";
if (!location.pathname.startsWith('/admin')) {
  try {
    const saved=JSON.parse(localStorage.getItem('wellio-manager-conditions-v1')||'{}');
    window.preview.products=WellioPricing.apply(window.preview.products,saved.overrides||{});
  } catch(e) {console.warn(e.message)}
}
const pages={'#designer':'/catalog/','#admin':'/admin/'};
function followLink(){
  if(Object.hasOwn(pages,location.hash)) location.replace(pages[location.hash]);
}
window.addEventListener('hashchange',followLink);
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
followLink();
"""
write(out / 'demo.js', 'window.preview='+json.dumps(data,ensure_ascii=False)+demo_logic)
copyfile(portal / 'pricing.js',out/'pricing.js')
scripts='<script src="/pricing.js"></script><script src="/demo.js"></script>'
landing=read(home / 'index.html').replace('../Wellio-Admin.html#designer','/catalog/').replace('../Wellio-Admin.html#admin','/admin/')
# Keep the landing text, navigation and calculator independent of media loading.
example = next(p for p in data['products'] if p['id']=='WDH10349GX')
sample = {k: example[k] for k in ('id','retail','price','reward')}
landing_script=read(portal/'pricing.js')+'\nwindow.preview='+json.dumps({'products':[sample]})+demo_logic+read(home/'app.js')+"""
const example=window.preview.products.find(p=>p.id==='WDH10349GX');
if(example){
  Object.assign(demo,{retail:example.retail,client:example.price,fee:example.reward});
  calculate(0);
}
"""
landing=landing.replace('<link rel="stylesheet" href="style.css">','<style>'+read(home/'style.css')+'</style>')
landing=landing.replace('<script defer src="app.js"></script>','')
write(out/'index.html',landing.replace('</body>','<script>'+landing_script+'</script></body>'))
back='<a class="landing-return" href="/">← Партнёрская программа Wellio</a>'
for target, page, code in [(catalog,'index.html','app.js'), (admin,'admin.html','admin.js')]:
    html=read(portal/page).replace('<body>','<body>'+back)
    html=html.replace('<script src="pricing.js"></script>','').replace('<script src="'+code+'">',scripts+'<script src="'+code+'">')
    html=html.replace('href="assets/', 'href="/catalog/assets/').replace('src="assets/', 'src="/catalog/assets/').replace('href="style.css"', 'href="/catalog/style.css"')
    write(target/'index.html',html)
    write(target/code,read(portal/code).replace("'assets/'+", "'/catalog/assets/'+"))
copyfile(portal/'style.css',catalog/'style.css')
copyfile(portal/'admin.css',admin/'admin.css')
