import json,math,sys,os,subprocess,wave
from multiprocessing import Pool
import numpy as np
from PIL import Image,ImageDraw,ImageFilter,ImageFont
import soundfile as sf
FPS=30;W,H=1080,1920;SX,SY,SW,SH=218,227,644,1392;K=SW/390;ST=47
F='/home/user/idnails/marketing/video-agendamento/'
def rec(n):d=json.load(open(f'rec/{n}.json'));return d['dur'],d['q'],[[t,x,y+ST,b] for t,x,y,b in d['d']]
def junta(*r):
    T=0;q=[];d=[]
    for a in r:
        q+=[[t+T,f] for t,f in a[1]];d+=[[t+T,*z] for t,*z in a[2]];T+=a[0]
    return T,q,d
lk=(5.7,[[0,'preto'],[2.5,'lk0.png'],[2.62,'lk1.png']],[[5.0,215,345,0],[5.15,215,345,1],[5.35,215,345,0]])
wa=(4.3,[[0,'wa0.png'],[3.75,'wa1.png']],[[3.6,125,477,0],[3.75,125,477,1],[3.95,125,477,0]])
VD=[sf.info(f'v{i}.wav').duration for i in range(9)]
# nome, gravação, pessoa, hora, falas (índice), legendas
C=[(rec('c1'),'jul','10:14',0,["A Júlia viu as fotos do salão","no Instagram, e adorou.","E ali na bio, tinha um link","pra marcar horário."]),
(junta(rec('c2'),rec('c3')),'jul','10:15',1,["Ela abriu,","e escolheu a manicure."]),
(rec('c4'),'jul','10:15',2,["Olhou os serviços com calma,","e ficou com a esmaltação em gel."]),
(rec('c5'),'jul','10:16',3,["Viu um dia, viu outro...","e pegou terça-feira,","às duas e quinze da tarde."]),
(rec('c6'),'jul','10:16',4,["Conferiu tudo, e pediu o horário.","Sem precisar esperar","ninguém responder."]),
(lk,'cam','',5,["Do outro lado, a Camila tava","no meio de um atendimento.","E o celular avisou."]),
(rec('c7'),'cam','10:18',6,["Ela abriu a agenda,","viu quem era, confirmou...","e voltou pro trabalho."]),
(junta(wa,rec('c8')),'jul','12:15',7,["Na terça, duas horas antes,","a Júlia recebeu o lembrete","no WhatsApp.","Um toque, e tá confirmado."])]
CE=[];T=0
for i,(r,p,h,v,l) in enumerate(C):
    d=max(r[0],VD[v]+.55);CE.append((T,d,r,p,h,v,l));T+=d
FIM=T;TOT=T+VD[8]+1.4
if __name__=='__main__':print('total',round(TOT,2),[round(c[0],1) for c in CE],round(FIM,1))
def fundo(p):
    im=Image.new('RGB',(W+160,H+160),'#d9c3b4' if p=='jul' else '#dba9b8');d=ImageDraw.Draw(im)
    if p=='jul':
        for y in range(H+160):d.line([(0,y),(W+160,y)],fill=(int(226-y*.03),int(210-y*.036),int(196-y*.04)))
        d.rectangle([-50,-50,430,980],fill='#fbf4e6');d.rectangle([180,-50,215,980],fill='#e3d5c0');d.ellipse([880,120,1230,760],fill='#6f8a5f');d.ellipse([980,300,1300,900],fill='#587350');d.rounded_rectangle([-80,1080,1400,2300],150,fill='#b99b86');d.rounded_rectangle([640,1180,1130,1700],80,fill='#c67f8d')
    else:
        d.rectangle([-50,1250,1400,2200],fill='#f3ebe8');
        for r,y in enumerate((260,560,860)):
            d.rectangle([-50,y+130,1400,y+165],fill='#a8765a')
            for k in range(9):d.rounded_rectangle([20+k*140,y,100+k*140,y+130],18,fill=['#b3164a','#e9b9c6','#5d1c44','#ea6a5e','#f4e6e0','#0f766e','#d9a08b','#7b4b94','#a3123f'][(k+r*2)%9])
        d.ellipse([720,980,1180,1400],fill='#fffaf0')
    return im.filter(ImageFilter.GaussianBlur(46))
G={}
def init():
    for p in('jul','cam'):
        G[p]=(fundo(p),Image.open(p+'Lx.png').convert('RGBA'))
        for s in 'th':
            a=np.array(Image.open(f'{p}R{s}.png').convert('RGBA'));G[p+s]=a
    m=Image.new('L',(W,H),0);ImageDraw.Draw(m).rounded_rectangle([SX-26,SY-30,SX+SW+26,SY+SH+30],90,fill=255);G['m']=np.asarray(m)>0
    G['bar']=ImageFont.truetype('/usr/share/fonts/opentype/inter/Inter-SemiBold.otf',26);G['leg']=ImageFont.truetype(F+'montserrat-latin-wght-normal.woff2',50);G['leg'].set_variation_by_axes([800]);G['lab']=ImageFont.truetype(F+'gabarito-latin-wght-normal.woff2',56);G['lab'].set_variation_by_axes([800]);G['fim']=Image.open('fim.png').convert('RGB')
ez=lambda x:(lambda v:v*v*(3-2*v))(min(1,max(0,x)))
REP=(372,742)
def dedo(d,t):
    a=None;b=None
    for e in d:
        if e[0]<=t:a=e
        else:
            b=e;break
    if not a:
        if not b:return(*REP,0)
        k=ez(1-(b[0]-t)/.65);return REP[0]+(b[1]-REP[0])*k,REP[1]+(b[2]-REP[1])*k,0
    if not b:
        k=ez((t-a[0]-.12)/.7);return a[1]+(REP[0]-a[1])*k,a[2]+(REP[1]-a[2])*k,a[3]
    g=b[0]-a[0]
    if g<1.15 or a[3]:
        k=(t-a[0])/g if g<.05 else ez((t-a[0])/g);return a[1]+(b[1]-a[1])*k,a[2]+(b[2]-a[2])*k,a[3]
    l=min(.6,g*.45);k=1-ez((t-a[0]-.1)/l)
    if k>0:o=a
    else:o=b;k=ez(1-(b[0]-t)/l)
    # recuo curto: a mão sai da frente mas não some
    rx=min(385,o[1]+95);ry=min(770,o[2]+175)
    return rx+(o[1]-rx)*k,ry+(o[2]-ry)*k,0
def press(d,t):return sum(dedo(d,t+o)[2] for o in(-.05,-.02,.01,.04))/4
def quadro(n):
    t=n/FPS;s=f'q/{n:05d}.jpg'
    if t>=FIM:
        k=ez((t-FIM)/.5);im=G['fim'];z=1+.02*(t-FIM)/6;w=int(W*z);h=int(H*z);im=im.resize((w,h)).crop(((w-W)//2,(h-H)//2,(w-W)//2+W,(h-H)//2+H))
        im=Image.blend(Image.new('RGB',(W,H),'#fff5f8'),im,k);im.save(s,quality=93);return
    c=[c for c in CE if c[0]<=t][-1];T0,D,(rd,q,d),p,hr,v,leg=c;u=t-T0;bg,L=G[p]
    f=[x for x in q if x[0]<=u+1e-6][-1][1]
    fr=Image.new('RGBA',(W,H),(0,0,0,0));tela=Image.new('RGB',(SW+8,SH+8),'#fff' )
    if f=='preto':tela.paste('#0a0709',[0,0,SW+8,SH+8])
    elif f.startswith('rec'):
        tela.paste(Image.open(f).convert('RGB').resize((SW,round(797*K)),Image.LANCZOS),(4,4+round(ST*K)))
    else:tela.paste(Image.open(f).convert('RGB').resize((SW,SH),Image.LANCZOS),(4,4))
    if hr and f!='preto':ImageDraw.Draw(tela).text((46,30),hr,font=G['bar'],fill='#1c1c1c')
    fr.paste(tela,(SX-4,SY-4));fr.alpha_composite(L)
    x,y,_=dedo(d,u);a=press(d,u);x+=1.2*math.sin(t*2.1);y+=1.6*math.sin(t*1.7+1)
    X=round(SX+x*K)-1000;Y=round(SY+y*K)-1450
    def corte(A):
        R=A[max(0,-Y):max(0,-Y)+H,-X:-X+W].astype(np.float32);y0=max(0,Y);o=np.zeros((H,W,4),np.float32);hh=min(R.shape[0],H-y0);ww=min(R.shape[1],W);o[y0:y0+hh,:ww]=R[:hh,:ww]
        o[(o[...,:3].max(-1)<14)&(o[...,3]<150)&~G['m']]=0;return o
    if 0<a<1:
        A1,A2=corte(G[p+'t']),corte(G[p+'h']);al=A1[...,3:]*a+A2[...,3:]*(1-a);full=np.concatenate([(A1[...,:3]*A1[...,3:]*a+A2[...,:3]*A2[...,3:]*(1-a))/np.maximum(al,1e-3),al],-1)
    else:full=corte(G[p+('t' if a else 'h')])
    fr.alpha_composite(Image.fromarray(full.astype(np.uint8)))
    z=1.0+.025*ez(u/D);ang=.35*math.sin(t*.9);dx=5*math.sin(t*.8);dy=6*math.sin(t*.63+.5)
    pre=np.asarray(fr).astype(np.float32);pre[...,:3]*=pre[...,3:]/255;fr=Image.fromarray(pre.astype(np.uint8))
    ca,sa=math.cos(math.radians(ang))/z,math.sin(math.radians(ang))/z;cx,cy=W/2,H/2
    fr=fr.transform((W,H),Image.AFFINE,(ca,sa,cx-ca*(cx+dx)-sa*(cy+dy),-sa,ca,cy+sa*(cx+dx)-ca*(cy+dy)),Image.BICUBIC)
    ox=80+int(dx*.5);oy=80+int(dy*.5);b=np.asarray(bg.crop((ox,oy,ox+W,oy+H))).astype(np.float32);A=np.asarray(fr).astype(np.float32)
    im=Image.fromarray(np.clip(A[...,:3]+b*(1-A[...,3:]/255),0,255).astype(np.uint8));dr=ImageDraw.Draw(im)
    if v==7 and u<4.3:
        k=ez(u/.4);w=dr.textlength('2 horas antes',font=G['lab']);dr.rounded_rectangle([540-w/2-40,70,540+w/2+40,166],48,fill='#ffffff');dr.text((540,117),'2 horas antes',font=G['lab'],fill='#4a1435',anchor='mm')
    tv=u-.25;tot=sum(map(len,leg));ac=0
    for li in leg:
        i0=ac/tot*VD[v];ac+=len(li);i1=ac/tot*VD[v]
        if i0<=tv<i1+(.25 if li is leg[-1] else 0):dr.text((540,1752),li,font=G['leg'],fill='#fff',stroke_width=7,stroke_fill='#3a0f28',anchor='mm')
    if t<.25:im=Image.blend(Image.new('RGB',(W,H),'#fff5f8'),im,ez(t/.25))
    im.save(s,quality=93)
if __name__=='__main__':
    os.makedirs('q',exist_ok=True);N=int(TOT*FPS)
    if len(sys.argv)>1 and sys.argv[1]=='f':init();[quadro(int(float(x)*FPS)) for x in sys.argv[2].split(',')]
    else:
        a,b=(int(x) for x in sys.argv[1].split('-')) if len(sys.argv)>1 else (0,N)
        with Pool(4,init) as P:list(P.imap_unordered(quadro,range(a,min(b,N)),8))
