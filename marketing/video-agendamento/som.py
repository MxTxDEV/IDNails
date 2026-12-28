# Trilha original simples (violão sintetizado, 96 bpm) + toques e avisos no tempo das telas.
import sys,wave,numpy as np
R=44100;T=25;x=np.zeros(R*T+R);rng=np.random.default_rng(3)
def put(s,t):
    i=int(t*R);n=min(len(s),len(x)-i);x[i:i+n]+=s[:n]
def pluck(f,d=1.6,v=.16):
    p=int(R/f);b=rng.uniform(-1,1,p);b=(b+np.roll(b,1))/2;o=np.empty(int(R*d))
    for i in range(0,len(o),p):
        o[i:i+p]=b[:len(o[i:i+p])];b=.996*(b+np.roll(b,1))/2
    return o*v
hz=lambda m:440*2**((m-69)/12);beat=60/96
ac=[[48,55,60,64,67],[45,52,57,60,64],[41,48,57,60,65],[43,50,55,59,62]]
for bar in range(10):
    a=ac[bar%4]
    for j,k in enumerate([0,2,3,4,2,3,1,3]): put(pluck(hz(a[k]),v=.13 if j else .2),bar*4*beat+j*beat/2)
    if bar>=1:
        for j in (1,3):
            n=int(.09*R);put(rng.normal(0,.05,n)*np.exp(-np.arange(n)/(R*.02)),(bar*4+j)*beat)
def tom(fs,d,v):
    t=np.arange(int(R*d))/R;return sum(np.sin(2*np.pi*f*t) for f in fs)*np.exp(-t*9)*v
for t in (3.75,4.65,5.55,6.35,7.05,8.15,9.05): put(tom([1900],.06,.10),t)
for t in (11.78,15.78): put(tom([1046.5],.4,.13),t);put(tom([1568],.6,.13),t+.13)
put(tom([523,659,784],2,.09),22.1)
x=x[:R*T];x[-R:]*=np.linspace(1,0,R)**1.5;x=np.tanh(x/np.abs(x).max()*1.1)*.8
with wave.open(sys.argv[1],'wb') as w: w.setnchannels(1);w.setsampwidth(2);w.setframerate(R);w.writeframes((x*32767).astype('<i2').tobytes())
