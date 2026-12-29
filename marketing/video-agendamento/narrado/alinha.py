import numpy as np,soundfile as sf
from kokoro_onnx import Kokoro
k=Kokoro('kokoro.onnx','voices.bin')
P=["Você ainda perde tempo","usando caderno","para os agendamentos do seu salão?","Olha como pode ser.","A Júlia viu as unhas","no Instagram,","amou,","e clicou no link da baio.","Escolheu a manicure,","a esmaltação em gel,","e um horário bom,","terça,","às duas e quinze.","Pronto.","Pediu o horário,","sem esperar ninguém responder.","A Camila estava atendendo,","e o celular avisou.","Ela confirmou,","e voltou pro trabalho.","Duas horas antes,","a Júlia recebeu o lembrete,","e confirmou com um toque.","I dê neils.","Sua cliente agenda.","Você atende.","Clique em Saiba Mais."]
xs=[];b=[0]
for p in P:
    a,r=k.create(p,voice='pf_dora',speed=1.0,lang='pt-br');n=int(len(a)*16000/r);a=np.interp(np.arange(n)*r/16000,np.arange(len(a)),a)
    e=np.where(np.abs(a)>.02)[0];a=a[max(0,e[0]-400):e[-1]+800];xs.append(a);b.append(b[-1]+len(a))
s=np.concatenate(xs);e,_=sf.read('el16.wav')
def mf(x):
    w,h=400,160;n=(len(x)-w)//h;fr=np.stack([x[i*h:i*h+w] for i in range(n)])*np.hanning(w);S=np.abs(np.fft.rfft(fr,512))**2
    m=lambda f:2595*np.log10(1+f/700);im=lambda v:700*(10**(v/2595)-1);c=np.floor(513*im(np.linspace(m(80),m(7600),42))/16000).astype(int);B=np.zeros((40,257))
    for i in range(40):
        for j in range(c[i],c[i+1]):B[i,j]=(j-c[i])/(c[i+1]-c[i])
        for j in range(c[i+1],c[i+2]):B[i,j]=(c[i+2]-j)/(c[i+2]-c[i+1])
    L=np.log(S@B.T+1e-6);D=np.cos(np.pi/40*(np.arange(40)+.5)[None]*np.arange(1,14)[:,None]);C=L@D.T
    C=np.hstack([C,.3*(L.sum(1,keepdims=True)-L.sum(1).mean())]);C=(C-C.mean(0))/C.std(0);return np.hstack([C,np.gradient(C,axis=0)*1.5])
A,B=mf(s),mf(e);d=np.sqrt(((A[:,None]-B[None])**2).sum(-1));n,m=d.shape;D=np.full((n+1,m+1),1e9);D[0,0]=0
for i in range(1,n+1):
    for j in range(max(1,int(i*m/n)-500),min(m,int(i*m/n)+500)+1):D[i,j]=d[i-1,j-1]+min(D[i-1,j-1],D[i-1,j]+.4,D[i,j-1]+.4)
i,j=n,m;M={}
while i>0 and j>0:
    M[i-1]=j-1;q=np.argmin([D[i-1,j-1],D[i-1,j]+.4,D[i,j-1]+.4]);i-=q!=2;j-=q!=1
for p,x in zip(P,b):
    f=min(n-1,x//160);
    while f not in M:f+=1
    print(f'{M[f]*.01:6.2f}  {p}')
