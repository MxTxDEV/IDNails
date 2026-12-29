import json,math,sys,os,subprocess,wave
from multiprocessing import Pool
import numpy as np
from PIL import Image,ImageDraw,ImageFilter,ImageFont
import soundfile as sf
FPS=30;W,H=1080,1920;SX,SY,SW,SH=186,102,708,1532;K=SW/390;ST=47
F='/home/user/idnails/marketing/video-agendamento/'
def rec(n):d=json.load(open(f'rec/{n}.json'));return d['dur'],d['q'],[[t,x,y+ST,b] for t,x,y,b in d['d']]
def junta(*r):
    T=0;q=[];d=[]
    for a in r:
        q+=[[t+T,f] for t,f in a[1]];d+=[[t+T,*z] for t,*z in a[2]];T+=a[0]
    return T,q,d
def corta(r,*tr):
    """mantém só os trechos (início, fim) da gravação"""
    T=0;q=[];d=[]
    for a,b in tr:
        ini=[x for x in r[1] if x[0]<=a+1e-6][-1];q+=[[T,ini[1]]]+[[t-a+T,f] for t,f in r[1] if a<t<b];d+=[[t-a+T,*z] for t,*z in r[2] if a<=t<b];T+=b-a
    return T,q,d
lk=(2.9,[[0,'preto'],[1.7,'lk0.png'],[1.78,'lk1.png']],[[2.45,215,345,0],[2.55,215,345,1],[2.75,215,345,0]])
wa=(2.6,[[0,'wa0.png'],[2.15,'wa1.png']],[[2.0,118,394,0],[2.15,118,394,1],[2.35,118,394,0]])
# início de cada cena no tempo da narração (com as pausas de audio3.py)
HOOK=4.35
INI=[HOOK,10.05,12.05,14.0,17.1,21.2,24.1,26.8,31.35]
C=[(corta(rec('c1'),(.35,6.15)),'jul','10:14'),
(junta(corta(rec('c2'),(1.15,2.25)),corta(rec('c3'),(.9,2.35))),'jul','10:15'),
(corta(rec('c4'),(4.2,6.75)),'jul','10:15'),
(corta(rec('c5'),(.9,2.45),(4.0,6.65)),'jul','10:16'),
(corta(rec('c6'),(1.85,6.57)),'jul','10:16'),
(lk,'cam',''),
(corta(rec('c7'),(.8,4.7)),'cam','10:18'),
(junta(wa,corta(rec('c8'),(.4,3.4))),'jul','12:15')]
LEG=[(0,"Você ainda perde tempo"),(1.36,"usando caderno"),(2.23,"para os agendamentos"),(3.05,"do seu salão?"),(3.85,None),(4.42,"Olha como pode ser."),(5.5,None),(5.7,"A Júlia viu as unhas"),(6.77,"no Instagram, amou"),(8.34,"e clicou no link da bio."),(9.95,None),(10.63,"Escolheu a manicure,"),(11.84,"a esmaltação em gel"),(13.03,"e um horário bom:"),(14.55,"terça, às duas e quinze."),(16.35,None),(17.25,"Pronto."),(17.9,"Pediu o horário"),(18.82,"sem esperar ninguém responder."),(20.8,None),(21.5,"A Camila estava atendendo,"),(22.95,"e o celular avisou."),(24.1,None),(24.24,"Ela confirmou"),(25.18,"e voltou pro trabalho."),(26.45,None),(26.94,"Duas horas antes,"),(28.14,"a Júlia recebeu o lembrete"),(29.67,"e confirmou com um toque."),(31.2,None)]
CE=[]
for i,(r,p,h) in enumerate(C):
    d=INI[i+1]-INI[i];k=d/r[0];CE.append((INI[i],d,(d,[[t*k,f] for t,f in r[1]],[[t*k,*z] for t,*z in r[2]]),p,h,i,None))
FIM=INI[8];TOT=37.7
if __name__=='__main__':print('total',TOT,[round(c[1]/x[0][0],2) for c,x in zip(CE,C)])
def fundo(p):
    if p=='cam':
        ok=json.load(open('../oi/ok.json'));im=Image.open('../oi/'+ok[148]+'.jpg').convert('RGB');w,h=im.size;im=im.crop((int(w*.1),0,int(w*.1)+int(h*.62),h)).resize((W+160,H+160),Image.LANCZOS);return Image.blend(im.filter(ImageFilter.GaussianBlur(30)),Image.new('RGB',im.size,'#f0dcd6'),.35)
    im=Image.new('RGB',(W+160,H+160));d=ImageDraw.Draw(im)
    for y in range(H+160):d.line([(0,y),(W+160,y)],fill=(int(233-y*.02),int(221-y*.026),int(210-y*.03)))
    d.rectangle([-50,-50,360,1100],fill='#fffaf0');d.ellipse([900,200,1330,1000],fill='#a9b69a');d.rounded_rectangle([-80,1350,1400,2300],150,fill='#cdb3a2')
    return im.filter(ImageFilter.GaussianBlur(70))
G={}
def init():
    for p in('jul','cam'):
        L=np.array(Image.open(p+'Lx.png').convert('RGBA')).astype(np.float32);c=L[...,:3];g=c.mean(-1,keepdims=True);pele=np.clip((c.max(-1,keepdims=True)-35)/25,0,1);L[...,:3]=c*(1-pele)+(g+(c-g)*.92)*.95*pele;
        im=Image.fromarray(np.clip(L,0,255).astype(np.uint8));P=np.array(im).astype(np.float32);P[...,:3]*=P[...,3:]/255;bl=np.asarray(Image.fromarray(P.astype(np.uint8)).filter(ImageFilter.GaussianBlur(7))).astype(np.float32).copy();bl[...,:3]=bl[...,:3]*255/np.maximum(bl[...,3:],1)
        yy,xx=np.mgrid[0:H,0:W];w=np.clip(np.maximum((yy-1668)/50,(156-xx)/8),0,1)[...,None].astype(np.float32);a0,a1=np.array(im).astype(np.float32),bl;al=a0[...,3:]*(1-w)+a1[...,3:]*w
        L=np.concatenate([(a0[...,:3]*a0[...,3:]*(1-w)+a1[...,:3]*a1[...,3:]*w)/np.maximum(al,1),al],-1);G[p]=(fundo(p),Image.fromarray(np.clip(L,0,255).astype(np.uint8)))
    q=4;st=Image.new('RGBA',((SW+8)*q,86*q),(0,0,0,0));d=ImageDraw.Draw(st);e=lambda *b:[v*q for v in b]
    d.rounded_rectangle(e(268,20,448,68),24*q,fill='#000')
    for i in range(4):d.rounded_rectangle(e(546+i*8,48-i*5-6,551+i*8,52),2*q,fill='#111')
    for i,r in enumerate((20,13,6)):d.arc(e(599-r,53-r,599+r,53+r),222,318,fill='#111',width=4*q)
    d.rounded_rectangle(e(628,32,668,52),6*q,outline='#111',width=2*q);d.rounded_rectangle(e(632,36,658,48),3*q,fill='#111');d.rounded_rectangle(e(670,38,673,46),1*q,fill='#111');G['st']=st.resize((SW+8,86),Image.LANCZOS)
    m=Image.new('L',(W,H),0);ImageDraw.Draw(m).rounded_rectangle([SX-26,SY-30,SX+SW+26,SY+SH+30],90,fill=255);G['m']=np.asarray(m)>0
    G['bar']=ImageFont.truetype('/usr/share/fonts/opentype/inter/Inter-SemiBold.otf',26);G['leg']=ImageFont.truetype(F+'montserrat-latin-wght-normal.woff2',50);G['leg'].set_variation_by_axes([800]);G['lab']=ImageFont.truetype(F+'gabarito-latin-wght-normal.woff2',56);G['lab'].set_variation_by_axes([800]);G['fim']=Image.open('fim.png').convert('RGB')
ez=lambda x:(lambda v:v*v*(3-2*v))(min(1,max(0,x)))
def bola(d,t):
    """posição, opacidade e pressão do toque no instante t"""
    a=b=None
    for e in d:
        if e[0]<=t:a=e
        else:b=e;break
    if a and b and (a[3] or b[0]-a[0]<.45):
        k=ez((t-a[0])/max(b[0]-a[0],1e-3));return a[1]+(b[1]-a[1])*k,a[2]+(b[2]-a[2])*k,1,a[3]
    if b and b[0]-t<.42:
        k=1-(b[0]-t)/.42
        if a and a[0]>b[0]-1.6:o=(a[1],a[2])
        else:o=(b[1]+46,b[2]+70)
        e=ez(k);return o[0]+(b[1]-o[0])*e,o[1]+(b[2]-o[1])*e,ez(k*1.7),0
    if a and t-a[0]<.3:return a[1],a[2],1-ez((t-a[0])/.3),a[3]
    return None
def desenha(im,d,u):
    S=2;pts=[(bola(d,u-j*.009),j) for j in range(20,-1,-1)];b=bola(d,u)
    if not b:return
    o=Image.new('RGBA',(W*S//1,H*S//1),(0,0,0,0)) if False else None
    x,y,al,_=b;pr=sum((bola(d,u+q) or (0,0,0,0))[3] for q in(-.05,-.02,.01,.04))/4
    R0=460;cx=SX+x*K;cy=SY+y*K;L=Image.new('RGBA',(R0*2,R0*2),(0,0,0,0));dr=ImageDraw.Draw(L)
    def circ(px,py,r,**k):
        c=((px-cx)*S+R0,(py-cy)*S+R0);dr.ellipse([c[0]-r*S,c[1]-r*S,c[0]+r*S,c[1]+r*S],**k)
    for p,j in pts:
        if p and j and abs(p[0]-x)+abs(p[1]-y)>2:
            T=Image.new('RGBA',L.size,(0,0,0,0));td=ImageDraw.Draw(T);c=((SX+p[0]*K-cx)*S+R0,(SY+p[1]*K-cy)*S+R0);r=(32-1.2*j)*S;td.ellipse([c[0]-r,c[1]-r,c[0]+r,c[1]+r],fill=(190,24,93,int(16*al)));L.alpha_composite(T)
    # onda do toque
    ini=[e[0] for i,e in enumerate(d) if e[3] and (i==0 or not d[i-1][3]) and 0<=u-e[0]<.5]
    if ini:
        k=(u-ini[-1])/.5;circ(cx,cy,34+52*ez(k),outline=(190,24,93,int(210*(1-k))),width=int(6*S*(1-k))+2)
    r=36-7*pr;circ(cx,cy,r+3,fill=(60,10,35,int(45*al)));circ(cx,cy,r,fill=(190,24,93,int((95+75*pr)*al)),outline=(255,255,255,int(245*al)),width=5*S)
    L=L.resize((R0,R0),Image.LANCZOS);im.alpha_composite(L,(0,0)) if False else None
    X=int(round(cx-R0/2));Y=int(round(cy-R0/2));c=Image.new('RGBA',im.size,(0,0,0,0));c.paste(L,(X,Y));im.alpha_composite(c)
def legenda(dr,t):
    li=[x for x in LEG if x[0]<=t][-1][1]
    if li:dr.text((540,1762),li,font=G['leg'],fill='#fff',stroke_width=7,stroke_fill='#3a0f28',anchor='mm')
def quadro(n):
    t=n/FPS;s=f'q/{n:05d}.jpg'
    if t>=FIM:
        k=ez((t-FIM)/.5);im=G['fim'];z=1+.02*(t-FIM)/6;w=int(W*z);h=int(H*z);im=im.resize((w,h)).crop(((w-W)//2,(h-H)//2,(w-W)//2+W,(h-H)//2+H))
        im=Image.blend(Image.new('RGB',(W,H),'#fff5f8'),im,k);im.save(s,quality=93);return
    if t<HOOK-.15:
        im=Image.open(f'hk/h{n:04d}.jpg').convert('RGB');legenda(ImageDraw.Draw(im),t);im.save(s,quality=93);return
    c=([c for c in CE if c[0]<=t] or CE[:1])[-1];T0,D,(rd,q,d),p,hr,v,leg=c;u=max(0,t-T0);bg,L=G[p]
    f=[x for x in q if x[0]<=u+1e-6][-1][1]
    fr=Image.new('RGBA',(W,H),(0,0,0,0));tela=Image.new('RGB',(SW+8,SH+8),'#fff' )
    if f=='preto':tela.paste('#0a0709',[0,0,SW+8,SH+8])
    elif f.startswith('rec'):
        tela.paste(Image.open(f).convert('RGB').resize((SW,round(797*K)),Image.LANCZOS),(4,4+round(ST*K)))
    else:tela.paste(Image.open(f).convert('RGB').resize((SW,SH),Image.LANCZOS),(4,4))
    if hr and f!='preto':tela.paste(G['st'],(0,0),G['st']);ImageDraw.Draw(tela).text((62,29),hr,font=G['bar'],fill='#111')
    fr.paste(tela,(SX-4,SY-4));fr.alpha_composite(L)
    desenha(fr,d,u)
    z=1.0+.025*ez(u/D);ang=.22*math.sin(t*.9);dx=3*math.sin(t*.8);dy=4*math.sin(t*.63+.5)
    pre=np.asarray(fr).astype(np.float32);pre[...,:3]*=pre[...,3:]/255;fr=Image.fromarray(pre.astype(np.uint8))
    ca,sa=math.cos(math.radians(ang))/z,math.sin(math.radians(ang))/z;cx,cy=W/2,H/2
    fr=fr.transform((W,H),Image.AFFINE,(ca,sa,cx-ca*(cx+dx)-sa*(cy+dy),-sa,ca,cy+sa*(cx+dx)-ca*(cy+dy)),Image.BICUBIC)
    en=1-(1-min(1,max(0,(t-HOOK+.15)/.6)))**3
    if en<1:fr=fr.transform((W,H),Image.AFFINE,(1,0,0,0,1,-H*(1-en)),Image.BICUBIC)
    ox=80+int(dx*.5);oy=80+int(dy*.5);b=np.asarray(bg.crop((ox,oy,ox+W,oy+H))).astype(np.float32);A=np.asarray(fr).astype(np.float32)
    if en<1:b=b*en+np.asarray(Image.open(f'hk/h{min(n,149):04d}.jpg').convert('RGB').filter(ImageFilter.GaussianBlur(1+22*en))).astype(np.float32)*(1-en)
    im=Image.fromarray(np.clip(A[...,:3]+b*(1-A[...,3:]/255),0,255).astype(np.uint8));dr=ImageDraw.Draw(im)
    if v==7 and u<D*.5:
        k=ez(u/.4);w=dr.textlength('2 horas antes',font=G['lab']);dr.rounded_rectangle([540-w/2-40,1262,540+w/2+40,1358],48,fill='#be185d');dr.text((540,1309),'2 horas antes',font=G['lab'],fill='#fff',anchor='mm')
    legenda(dr,t)
    im.save(s,quality=93)
if __name__=='__main__':
    os.makedirs('q',exist_ok=True);N=int(TOT*FPS)
    if len(sys.argv)>1 and sys.argv[1]=='f':init();[quadro(int(float(x)*FPS)) for x in sys.argv[2].split(',')]
    else:
        a,b=(int(x) for x in sys.argv[1].split('-')) if len(sys.argv)>1 else (0,N)
        with Pool(4,init) as P:list(P.imap_unordered(quadro,range(a,min(b,N)),8))
