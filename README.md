# Nashty Menu

Menu digital Nashty Hot Chicken (Galaxy, Bekasi Selatan): menu untuk tamu lewat QR code, plus dashboard staf.
Digital menu for Nashty Hot Chicken (Galaxy, Bekasi Selatan): a guest menu opened from a QR code, plus a staff dashboard.

## Status

Tahap 1: desain (wireframe dan mockup). Website asli belum dibuat.
Stage 1: design (wireframe and mockup). The real site is not built yet.

- `design/wireframe.html`: wireframe hitam-putih / black-and-white wireframe
- `design/mockup.html`: mockup lengkap, bisa dibuka langsung di browser / full mockup, open it in a browser
- `design/screenshots/`: tangkapan layar 390px / screenshots at 390px
- `design/src/mockup.src.html`: sumber mockup / mockup source

Build ulang mockup / rebuild the mockup:

```
node design/tools/build-mockup.js design/src/mockup.src.html design/mockup.html design/tools/tabler-icons.json design/tools/qr.svg
```

Icons: Tabler Icons (MIT).
