import numpy as np
d=np.load('d.npy');x=d[:,:3].astype(np.float64);op=1/(1+np.exp(-d[:,10]))
# floor plane: points near y peak
f=(x[:,1]>0.08)&(x[:,1]<0.22)&(op>0.3)
A=np.c_[x[f,0],x[f,2],np.ones(f.sum())]; a,b,c=np.linalg.lstsq(A,x[f,1],rcond=None)[0]
n=np.array([-a,1,-b]);n/=np.linalg.norm(n)   # normal (y-down frame, floor normal pointing +y)
up=-n  # up direction is -y
print('floor tilt deg',np.degrees(np.arccos(abs(n[1]))))
# row direction: use slope from rows
ang=np.arctan(-0.06); rowdir=np.array([np.cos(ang),0,np.sin(ang)])
rowdir-=up*np.dot(rowdir,up); rowdir/=np.linalg.norm(rowdir)
zdir=np.cross(rowdir,up)
R=np.stack([rowdir,up,zdir])  # new = R @ old
p=(x@R.T)
# refine row angle in new frame
for it in range(2):
  s=(p[:,1]>0.5)&(p[:,1]<1.8)&(op>0.3)
  sl=[]
  for zc in np.quantile(p[s,2],[0.2,0.8]):
    pass
  break
fl=np.median(p[f,1]); p[:,1]-=fl
np.save('R.npy',R); np.save('p.npy',p.astype(np.float32))
print('x',np.quantile(p[:,0],[.005,.995]),'z',np.quantile(p[:,2],[.005,.995]))
for z0,z1,nm in [(-5.3,-4.4,'Af'),(-4.3,-3.5,'Ar'),(-3,-2,'Br'),(-2,-1,'Bf')]:
  pass
h,e=np.histogram(p[(op>0.3)&(p[:,1]>0.3)&(p[:,1]<1.8),2],bins=70)
for a_,b_ in zip(e,h): print(round(a_,2),b_)
