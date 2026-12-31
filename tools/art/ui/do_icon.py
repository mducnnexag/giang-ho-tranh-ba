"""Máy đo icon HUD (PM, độc lập với họa sĩ). python do-icon.py <kiểu> <ảnh ra>: đo màu, diện tích, trọng tâm bằng OpenCV."""
import cv2, numpy as np, os, sys
from PIL import Image, ImageDraw, ImageFont
H=os.path.dirname(os.path.abspath(__file__)); k=sys.argv[1]; D=(sys.argv[3] if len(sys.argv)>3 else f'{H}/icon/{k}')+'/'
P={'d':dict(sang='FBF3E0',chu='3F84B8',nhan='D9A441',son='C8402F'),'e':dict(sang='EAF6F0',chu='3E9C86',nhan='D9B25A',son='C24A3E'),'f':dict(sang='FFF8F2',chu='5FA9D4',nhan='F0A38F',son='D0483A')}[k]
RES={'res-luong':'E3B341','res-go':'A9744A','res-sat':'8FA6B8','res-danh-vong':P['chu']}
rgb=lambda h:np.array([int(h[i:i+2],16) for i in (0,2,4)],np.float32)/255
lab=lambda c:cv2.cvtColor(np.asarray(c,np.float32).reshape(1,-1,3),cv2.COLOR_RGB2LAB)[0]
T='/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
f1,f2=ImageFont.truetype(T,15),ImageFont.truetype(T,12)
ten=sorted(x[:-4] for x in os.listdir(D) if x.endswith('.png')); o=[]; hang=[]
for t in ten:
    im=cv2.cvtColor(cv2.imread(D+t+'.png',-1),cv2.COLOR_BGRA2RGBA); a=im[...,3]; m=a>127; n=m.sum()
    dt=100*n/m.size; ys,xs=np.nonzero(m); w,h=xs.max()-xs.min()+1,ys.max()-ys.min()+1; cx,cy=xs.mean()-95.5,ys.mean()-95.5
    L=lab(im[...,:3][m].astype(np.float32)/255); C=np.hypot(L[:,1],L[:,2]); hue=np.degrees(np.arctan2(L[:,2],L[:,1]))%360
    # số tông màu độc lập với bảng màu: điểm ảnh có sắc rõ, chia 24 nhóm sắc 15 độ (gộp hai nhóm kề), tính nhóm trên 4%
    b=np.histogram((hue[C>14]+8)%360,24,(0,360))[0]/n; tong=0; bb=b.copy()
    while bb.max()>.04: i=bb.argmax(); tong+=1; bb[[i-1,i,(i+1)%24]]=0
    if (C<=14).mean()>.04: tong+=1
    mau={'mau':RES[t],**({'sang':P['sang']} if t=='res-danh-vong' else {})} if t in RES else P
    # mỗi màu có 3 sắc độ: so chủ yếu theo sắc (a,b), nhẹ theo độ sáng
    S=[];N=[]
    for kk,v in mau.items():
        for s in ((.72,1,1.0),(1,1,1),(1,1,.55)): 
            c=rgb(v)*s[0]; c=c*s[2]+(1-s[2]); S.append(lab(c)[0]); N.append(kk)
    d=np.stack([np.sqrt(.12*(L[:,0]-c[0])**2+(L[:,1]-c[1])**2+(L[:,2]-c[2])**2) for c in S]); g=d.argmin(0); ngoai=100*(d.min(0)>16).mean()
    tl={kk:100*np.mean(np.array([x==kk for x in N])[g]&(d.min(0)<=16)) for kk in mau}
    nh=t.split('-')[0]; nha=nh=='ct' or t=='menu-tong-dan'; sai=[]
    if not 38<=dt<=48: sai.append('diện tích')
    if max(w,h)<136 or max(w,h)>160: sai.append('cỡ')
    if max(abs(cx),abs(cy))>5: sai.append('lệch tâm')
    if ngoai>3: sai.append('ngoài bảng')
    if tong>(2 if t=='res-danh-vong' else 1 if t in RES else 3): sai.append('nhiều màu')
    if nh in('menu','sk','ct','bc','hq') and (abs(tl['sang']-(45 if nha else 60))>12 or abs(tl['chu']-(45 if nha else 30))>12 or abs(tl['nhan']-10)>12): sai.append('tỉ lệ')
    if t!='hd-danh' and t not in RES and tl.get('son',0)>3 and nh!='tt': sai.append('có son')
    hang.append((t,im,dt,w,h,cx,cy,tong,ngoai,tl,sai)); print(f'{t:18s} đặc {dt:4.1f}% hộp {w:3d}x{h:3d} tâm {cx:+5.1f},{cy:+5.1f} tông {tong} ngoài {ngoai:4.1f}% '+' '.join(f'{a}{b:.0f}' for a,b in tl.items())+('  SAI: '+', '.join(sai) if sai else '  ĐẠT'))
dat=sum(not x[-1] for x in hang); A=np.array([x[2] for x in hang]); print(f'== {k}: đạt {dat}/{len(hang)}; diện tích đặc {A.min():.0f}-{A.max():.0f}% (lệch chuẩn {A.std():.1f}); tông màu trung bình {np.mean([x[7] for x in hang]):.1f}, nhiều nhất {max(x[7] for x in hang)}; ngoài bảng trung bình {np.mean([x[8] for x in hang]):.0f}%')
if len(sys.argv)>2:
    cot=9; W,Hh=176,226; r=-(-len(hang)//cot); sh=Image.new('RGB',(cot*W+16,r*Hh+56),'#fbf8f0'); dr=ImageDraw.Draw(sh)
    dr.text((14,16),f'Kiểu {k.upper()}: đạt {dat}/{len(hang)} icon, diện tích đặc {A.min():.0f} đến {A.max():.0f}%, trung bình {np.mean([x[7] for x in hang]):.1f} tông màu mỗi icon. Khung xanh: vùng an toàn. Khung đỏ: hộp bao. Dấu cộng: trọng tâm.',font=f1,fill='#222')
    CM={**{q:'#'+v for q,v in P.items()}}
    for i,(t,im,dt,w,h,cx,cy,tong,ng,tl,sai) in enumerate(hang):
        x,y=8+i%cot*W,48+i//cot*Hh; s=144; q=s/192; dr.rectangle((x+14,y,x+14+s,y+s),fill='#9dc163')
        ic=Image.fromarray(im).resize((s,s),Image.LANCZOS); sh.paste(ic,(x+14,y),ic)
        dr.rectangle((x+14+16*q,y+16*q,x+14+176*q,y+176*q),outline='#2f6fd0'); ys,xs=np.nonzero(im[...,3]>127)
        dr.rectangle((x+14+xs.min()*q,y+ys.min()*q,x+14+xs.max()*q,y+ys.max()*q),outline='#d02f2f')
        mx,my=x+14+(95.5+cx)*q,y+(95.5+cy)*q; dr.line((mx-6,my,mx+6,my),fill='#000',width=2); dr.line((mx,my-6,mx,my+6),fill='#000',width=2)
        px=x+14
        for kk,v in tl.items():
            ww=s*v/100; dr.rectangle((px,y+s+3,px+ww,y+s+13),fill=CM.get(kk) or '#'+RES[t],outline='#999'); px+=ww
        if px<x+14+s-1: dr.rectangle((px,y+s+3,x+14+s,y+s+13),fill='#e100e1')
        dr.text((x+14,y+s+17),t,font=f2,fill='#222'); dr.text((x+14,y+s+32),f'đặc {dt:.0f}%  {tong} tông',font=f2,fill='#222'); dr.text((x+14,y+s+47),'ĐẠT' if not sai else ', '.join(sai)[:24],font=f2,fill='#1b7a35' if not sai else '#c01818')
    sh.save(sys.argv[2])
sys.exit(dat<len(hang))
