import numpy as np, cv2, json, sys; sys.path.insert(0,'.')
import ortho2
U=0.04445; Y0=0.0939; PPM=600
ROWS={'A':dict(x0=-11.593,x1=-7.587,front=(5.15,5.56),rear=(4.05,4.55),flp=False,dev_z=5.38,face=+1,rk=(4.25,5.54)),
      'B':dict(x0=-11.464,x1=-7.467,front=(1.80,2.20),rear=(2.70,3.25),flp=True,dev_z=1.96,face=-1,rk=(1.84,3.13))}
def fill(img,n=3):
    for _ in range(n):
        mk=img.sum(2)==0
        if not mk.any(): break
        dl=cv2.dilate(img,np.ones((3,3),np.uint8)); img[mk]=dl[mk]
    return img
def render(r,which):
    c=ROWS[r]; ortho2.XMIN,ortho2.XMAX,ortho2.YMIN,ortho2.YMAX=c['x0']-0.02,c['x1']+0.02,0.0,2.05
    lp=c['flp'] if which=='front' else (not c['flp'])
    img=ortho2.face(*c[which],lp,ppm=PPM)
    return img,lp
if __name__=='__main__':
  dev=json.load(open('devices.json'))
  for r in 'AB':
    c=ROWS[r]
    for which in ['front','rear']:
      img,lp=render(r,which)
      img=fill(img,1)
      lut=np.array([min(255,int(255*(i/255)**0.9*1.05)) for i in range(256)],np.uint8)
      img=cv2.LUT(img,lut)
      cv2.imwrite(f'tex_{r}_{which}.png',img); print(r,which,img.shape,lp)
    # overlay check
    img=cv2.imread(f'tex_{r}_front.png'); ov=img.copy()
    _,lp=None,c['flp']
    w=(c['x1']-c['x0'])/5
    for i in range(5):
      k=f'{r}{i+1}'; cx=c['x0']+w*(i+0.5)
      for dv in dev[k]:
        yb=Y0+(dv['u']-1)*U; yt=yb+dv['h']*U
        xa,xb=cx-0.2413,cx+0.2413
        ua=int(((ortho2.XMAX-xa) if lp else (xa-ortho2.XMIN))*PPM); ub=int(((ortho2.XMAX-xb) if lp else (xb-ortho2.XMIN))*PPM)
        va=int((ortho2.YMAX-yt)*PPM); vb=int((ortho2.YMAX-yb)*PPM)
        cv2.rectangle(ov,(min(ua,ub),va),(max(ua,ub),vb),(0,255,255),2)
        cv2.putText(ov,f"U{dv['u']}",(min(ua,ub)+4,vb-4),0,0.45,(0,255,255),1)
      u=int(((ortho2.XMAX-cx) if lp else (cx-ortho2.XMIN))*PPM); cv2.putText(ov,k,(u-20,40),0,1.2,(255,255,0),3)
    cv2.imwrite(f'check_{r}.png',ov)
