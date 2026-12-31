"""Nén icon PNG 192x192 thành WebP cho giao diện: python xuat_icon.py <thư mục PNG> <thư mục WebP>."""
import glob, os, sys
import cv2, numpy as np
vao, ra = sys.argv[1:3]
os.makedirs(ra, exist_ok=True)
tong = 0
for f in sorted(glob.glob(vao + '/*.png')):
    ten = os.path.basename(f)[:-4]
    im = cv2.imread(f, -1).astype(np.float32)
    im[..., :3] *= im[..., 3:] / 255  # nhân alpha trước khi thu nhỏ để mép không bị viền tối
    if not ten.startswith(('ct-', 'sk-')):  # công trình và sự kiện hiện tới 112 px, icon khác tối đa 56 px
        im = cv2.resize(im, (112, 112), interpolation=cv2.INTER_AREA)
    im[..., :3] /= np.maximum(im[..., 3:], 1) / 255
    ten = f'{ra}/{ten}.webp'
    cv2.imwrite(ten, np.clip(im, 0, 255).round().astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 88])
    tong += os.path.getsize(ten)
print(f'{tong // 1024} KB')
