import re,numpy as np,soundfile as sf,wave,compor as c
R=48000;N=int(c.TOT*R);V=np.zeros(N)
from math import gcd
def le(f):
    a,r=sf.read(f);t=np.arange(int(len(a)*R/r))*r/R;return np.interp(t,np.arange(len(a)),a)
def put(b,a,t):i=int(t*R);b[i:i+len(a)]+=a[:max(0,len(b)-i)]
el=le('mn48.wav');pausas=[(0,0),(13.7,.6),(18.1,.7),(23.6,.4),(26.7,.5),(30.97,.5)];ac=0
for k,(p,s) in enumerate(pausas):
    ac+=s;f=pausas[k+1][0] if k+1<len(pausas) else len(el)/R;x=el[int(p*R):int(f*R)].copy();m=int(.012*R);x[:m]*=np.linspace(0,1,m);x[-m:]*=np.linspace(1,0,m);put(V,x,p+ac)
sf.write('voz4.wav',V,R)
# trilha e toques: reaproveita os instrumentos do projeto
s=open(c.F+'som.py').read();s=s[:s.index('ac=[[')];ns={};exec(s.replace('T=25',f'T={int(c.TOT)+2}'),ns);r0=44100
ac=[[48,55,60,64,67],[45,52,57,60,64],[41,48,57,60,65],[43,50,55,59,62]];beat=60/88
for b in range(int(c.TOT/(4*beat))+1):
    for j,k in enumerate([0,2,3,4,2,3,1,3]):ns['put'](ns['pluck'](ns['hz'](ac[b%4][k]),d=2,v=.12 if j else .18),b*4*beat+j*beat/2) if (b*4*beat+j*beat/2)<c.TOT-1.5 else None
m=ns['x'];M=np.interp(np.arange(N)/R,np.arange(len(m))/r0,m);M/=np.abs(M).max();k=int(1.2*R);M[-k:]*=np.linspace(1,0,k)
E=np.zeros(N);t=lambda fs,d,v:sum(np.sin(2*np.pi*f*np.arange(int(R*d))/R) for f in fs)*np.exp(-np.arange(int(R*d))/R*9)*v
for T0,D,r,*_ in c.CE:
    if isinstance(r,str):continue
    d=r[2]
    for a,b in zip([[0,0,0,0]]+d,d):
        if b[3] and not a[3]:put(E,t([1500],.03,.10),T0+b[0])
for x in[c.CE[5][0]+.32,c.CE[8][0]+.15]+[a for a,_ in c.AV]:put(E,t([1046.5],.4,.13),x);put(E,t([1568],.6,.13),x+.13)
sf.write('mus4.wav',M*.5,R);sf.write('efx4.wav',E,R)
