import json
from PIL import Image,ImageEnhance,ImageOps
ok=json.load(open('../oi/ok.json'));m=json.load(open('../oi/meta.json'))
C={75:(200,0,814,768),15:(60,50,620,750),34:(410,0,870,575),88:(300,250,714,768),50:(154,0,768,768),13:(240,90,782,768),9:(190,190,680,802),60:(560,150,1960,1900),82:(100,250,720,1024),52:(60,80,656,826),66:(480,60,978,683),28:(130,180,768,978)}
cr=[]
for n,b in C.items():
    im=Image.open(f'../oi/{ok[n]}.jpg').convert('RGB').crop(b);im=ImageOps.fit(im,(480,600),Image.LANCZOS)
    im=Image.blend(im,ImageOps.autocontrast(im,cutoff=1),.6);im=ImageEnhance.Brightness(im).enhance(1.05);im.save(f'real/{n}.jpg',quality=93)
    x=m[ok[n]];cr.append(f"| {n}.jpg | {x['titulo']} | {x['autor']} | {x['url']} | {x['lic']} |")
open('real/CREDITOS.md','w').write('| Arquivo | Título | Autor | Original | Licença |\n|---|---|---|---|---|\n'+'\n'.join(cr)+'\n');print('\n'.join(cr))
im=Image.new('RGB',(12*160,200))
for i,n in enumerate(C):im.paste(Image.open(f'real/{n}.jpg').resize((158,198)),(i*160,0))
im.save('g12.png')
