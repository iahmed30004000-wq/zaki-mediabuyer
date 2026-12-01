Slow phone (390×844 @2, 1.6 Mbps / 150 ms, CPU ×4, service worker block), 3 runs, median, label `after-final`, 2026-12-01T16:16:41.118Z

| metric | /office | /tasks | /rules | /dashboard |
|---|---|---|---|---|
| FCP (ms) | 1008 | 848 | 944 | 1136 |
| LCP (ms) | 1008 | 848 | 944 | 1136 |
| hydrated — the bar answers (ms) | 3195 | 2371 | 3305 | 3220 |
| interactive — first «＋» click answered (ms) | 3410 | 2541 | 3485 | 3728 |
| main thread busy until hydrated (ms) | 634 | 453 | 521 | 395 |
| TBT-like: long tasks above 50 ms, FCP → hydrated (ms) | 273 | 206 | 188 | 100 |
| JS until hydrated (KB gz / files) | 351 / 25 | 236 / 19 | 266 / 20 | 233 / 17 |
| JS in all (KB gz / files) | 530 / 30 | 236 / 19 | 266 / 20 | 292 / 22 |
| fonts (files / KB) | 4 / 119 | 2 / 73 | 10 / 264 | 10 / 264 |
| document (KB gz) | 58 | 45 | 48 | 53 |
| all bytes (KB) | 1121 | 403 | 627 | 665 |
| CLS | 0.001 | 0 | 0.006 | 0.002 |

/office: poster 1008 ms · first 3D frame 6143 ms (seen by the observer: 5223 ms) · full cast 10768 ms
bytes that had arrived at the first 3D frame (KB, median): total 763 · Document 58 · Image 9 · Font 119 · Stylesheet 31 · Script 530 · Fetch 16
long tasks from the first frame to the full cast (median): 12 tasks · longest 838 ms · sum 4136 ms
the map's notes (median, ms): effect 4413 · import-start 4431 · import-end 4432 · font 4433 · new-host 4433 · mount 4491 · init:env 4589 · init:home 4706 · init:screens 4708 · init:power 4708 · init:camera 4712 · init:packets-steam 4717 · init:outage-look 4717 · init:perf 4747 · first-modules 4747 · characters-stand-in 4824 · first-frame 5220 · mounted 5223 · poster-fading 5230 · people-start 5284 · init:rooms 6214 · poster-gone 7125 · cast-first 7741 · cast-full 10418
cast over time (middle run, ms → ready/total): 6143→0/13 · 8421→1/13 · 8931→3/13 · 10427→13/13

- /office: LCP element img[poster-light.webp].pointer-events-none
- /tasks: LCP element p.note «ما في مهام. ابدأ بأول مه»
- /rules: LCP element small «اضغط «قاعدة جديدة» واكتب»
- /dashboard: LCP element p.rounded-2xl «ما في أهداف لسا. اضغط «＋»
