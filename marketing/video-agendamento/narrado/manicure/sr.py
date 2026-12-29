import zipfile,pickle,numpy as np,onnx,onnxruntime as ort,sys,json
from onnx import helper as h,numpy_helper as nh
from PIL import Image
z=zipfile.ZipFile('esr.pth');root=[n for n in z.namelist() if n.endswith('data.pkl')][0][:-8]
class U(pickle.Unpickler):
    def persistent_load(s,p):return np.frombuffer(z.read(root+'data/'+p[2]),dtype=np.float16 if 'Half' in str(p[1]) else np.float32)
    def find_class(s,m,n):
        if n=='_rebuild_tensor_v2':return lambda st,off,size,stride,*a:st[off:off+int(np.prod(size))].reshape(size).astype(np.float32)
        if m=='collections':return super().find_class(m,n)
        if m.startswith('torch'):return n
        raise pickle.UnpicklingError(m+n)
P=U(z.open(root+'data.pkl')).load();P=P.get('params',P)
idx=sorted({int(k.split('.')[1]) for k in P});no=[];ini=[];x='x'
for i in idx:
    w=P[f'body.{i}.weight'];o=f'o{i}'
    if w.ndim==4:
        ini+=[nh.from_array(w,f'w{i}'),nh.from_array(P[f'body.{i}.bias'],f'b{i}')];no.append(h.make_node('Conv',[x,f'w{i}',f'b{i}'],[o],pads=[1]*4))
    else:ini.append(nh.from_array(w.reshape(-1,1,1),f'w{i}'));no.append(h.make_node('PRelu',[x,f'w{i}'],[o]))
    x=o
ini.append(nh.from_array(np.array([1,1,4,4],np.float32),'sc'))
no+=[h.make_node('DepthToSpace',[x],['ps'],blocksize=4,mode='CRD'),h.make_node('Resize',['x','','sc'],['up'],mode='nearest',coordinate_transformation_mode='asymmetric',nearest_mode='floor'),h.make_node('Add',['ps','up'],['y'])]
F=onnx.TensorProto.FLOAT;g=h.make_graph(no,'g',[h.make_tensor_value_info('x',F,[1,3,None,None])],[h.make_tensor_value_info('y',F,None)],ini)
s=ort.InferenceSession(h.make_model(g,opset_imports=[h.make_opsetid('',17)],ir_version=8).SerializeToString())
for nome,(x0,x1),id in(('m1',(215,665),'10fdbf51b39e3139'),('m2',(150,600),'10682674bf6e6f18')):
    im=Image.open(f'../oi/t_{id}.jpg').convert('RGB').crop((x0,0,x1,680));a=np.asarray(im,np.float32).transpose(2,0,1)[None]/255
    y=np.clip(s.run(None,{'x':a})[0][0].transpose(1,2,0),0,1)*255;r=Image.fromarray(y.astype(np.uint8));print(r.size)
    b=im.resize(r.size,Image.LANCZOS);r=Image.blend(b,r,.75);r=r.resize((1350,2040),Image.LANCZOS);r.save(nome+'.png')
