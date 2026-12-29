import re,numpy as np,soundfile as sf,wave,compor as c
R=48000;N=int(c.TOT*R);V=np.zeros(N)
from math import gcd
def le(f):
    a,r=sf.read(f);t=np.arange(int(len(a)*R/r))*r/R;return np.interp(t,np.arange(len(a)),a)
def put(b,a,t):i=int(t*R);b[i:i+len(a)]+=a[:max(0,len(b)-i)]
el=le('el48.wav');pausas=[(0,0),(9.98,.5),(13.45,.5),(15.40,.7),(19.1,.5),(24.2,.4),(28.55,.2)];ac=0
for k,(p,s) in enumerate(pausas):
    ac+=s;f=pausas[k+1][0] if k+1<len(pausas) else len(el)/R;x=el[int(p*R):int(f*R)].copy();m=int(.012*R);x[:m]*=np.linspace(0,1,m);x[-m:]*=np.linspace(1,0,m);put(V,x,p+ac)
sf.write('voz.wav',V,R)
# sons de toque e de mensagem (sem música, a pedido)
E=np.zeros(N);t=lambda fs,d,v:sum(np.sin(2*np.pi*f*np.arange(int(R*d))/R) for f in fs)*np.exp(-np.arange(int(R*d))/R*9)*v
for T0,D,(rd,q,d),*_ in c.CE:
    for a,b in zip([[0,0,0,0]]+d,d):
        if b[3] and not a[3]:put(E,t([1500],.03,.10),T0+b[0])
for x in(c.CE[5][0]+1.78,c.CE[7][0]+.05):put(E,t([1046.5],.4,.13),x);put(E,t([1568],.6,.13),x+.13)
sf.write('efx.wav',E,R)
