import numpy as np, cv2
p=np.load('p.npy');d=np.load('d.npy');op=1/(1+np.exp(-d[:,10]))
c=np.clip(0.5+0.2821*d[:,11:14],0,1)
m=op>0.15;p=p[m];c=c[m];op=op[m]
XMIN,XMAX,YMIN,YMAX=-11.75,-7.35,-0.05,2.25
def face(z0,z1,look_plus_z,ppm=300):
    s=(p[:,2]>z0)&(p[:,2]<z1)
    q=p[s];cc=c[s]
    w=int((XMAX-XMIN)*ppm);h=int((YMAX-YMIN)*ppm)
    if look_plus_z: u=((XMAX-q[:,0])*ppm).astype(int); dep=q[:,2]
    else: u=((q[:,0]-XMIN)*ppm).astype(int); dep=-q[:,2]
    v=((YMAX-q[:,1])*ppm).astype(int)
    ok=(u>=0)&(u<w)&(v>=0)&(v<h);u,v,dep,cc=u[ok],v[ok],dep[ok],cc[ok]
    o=np.argsort(-dep)  # far first, near last wins
    img=np.zeros((h*w,3),np.float32); img[v[o]*w+u[o]]=cc[o]
    img=(img.reshape(h,w,3)*255).astype(np.uint8)[:,:,::-1]
    mk=(img.sum(2)==0); med=cv2.medianBlur(img,3); img[mk]=med[mk]
    return img
def xpix(x,look_plus_z,ppm=300): return int(((XMAX-x) if look_plus_z else (x-XMIN))*ppm)
if __name__=='__main__':
  views={'Bfront':(1.80,2.20,True),'Brear':(2.70,3.25,False),'Arear':(4.05,4.55,True),'Afront':(5.15,5.55,False)}
  for k,(a,b,lp) in views.items():
    img=face(a,b,lp); cv2.imwrite(f'o_{k}.png',img)
    g=img.copy(); h,w=g.shape[:2]
    for x in np.arange(-11.7,-7.35,0.1):
        u=xpix(x,lp); th=2 if abs((x*10)%5)<0.01 or abs((x*10)%5-5)<0.01 else 1
        cv2.line(g,(u,0),(u,h),(0,160,255) if th==2 else (0,80,140),th)
        if th==2: cv2.putText(g,f'{x:.1f}',(u+3,25),0,0.6,(0,200,255),2)
    for y in np.arange(0,2.25,0.1):
        v=int((YMAX-y)*300); cv2.line(g,(0,v),(w,v),(255,120,0) if round(y*10)%5==0 else (120,60,0),1)
        cv2.putText(g,f'{y:.1f}',(3,v-3),0,0.5,(255,160,0),1)
    cv2.imwrite(f'g_{k}.png',g); print(k,g.shape)
