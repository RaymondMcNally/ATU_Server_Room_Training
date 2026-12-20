import numpy as np,sys
f=open(sys.argv[1],'rb');h=b''
while not h.endswith(b'end_header\n'): h+=f.readline()
d=np.fromfile(f,dtype='<f4').reshape(-1,14)
np.save('d.npy',d)
x=d[:,:3];op=1/(1+np.exp(-d[:,10]));sc=np.exp(d[:,7:10])
print('n',len(d));
for q in [0,0.01,0.5,0.99,1]: print(q,np.quantile(x,q,axis=0))
print('opacity med',np.median(op),'frac>0.5',(op>0.5).mean())
print('scale med',np.median(sc,axis=0),'p99',np.quantile(sc.max(1),0.99))
c=np.clip(0.5+0.2821*d[:,11:14],0,1);print('mean col',c.mean(0))
