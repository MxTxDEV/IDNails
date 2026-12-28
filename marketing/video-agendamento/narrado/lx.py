from PIL import Image;import numpy as np
for n in('jul','cam'):
    w=np.asarray(Image.open(n+'Lf.png').convert('RGBA')).astype(float);b=np.asarray(Image.open(n+'L0.png').convert('RGBA')).astype(float)
    dif=np.clip((w[...,:3]-b[...,:3]).max(-1)/255,0,1);a=b[...,3]/255*(1-dif)
    pm=np.dstack([b[...,:3]*(b[...,3:]/255),a*255]);h,ww=a.shape;print(n,ww,h)
    if ww>1080:pm=pm.reshape(h//2,2,ww//2,2,4).mean((1,3))
    rgb=np.where(pm[...,3:]>.3,pm[...,:3]*255/np.maximum(pm[...,3:],.3),0)
    Image.fromarray(np.dstack([np.clip(rgb,0,255),pm[...,3]]).astype('uint8')).save(n+'Lx.png')
