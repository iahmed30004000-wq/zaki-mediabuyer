Slow phone (390×844 @2, 1.6 Mbps / 150 ms, CPU ×4, service worker block), 3 runs, median, label `t3a-before`, 2026-12-02T15:41:31.333Z

| metric | /office | /tasks | /rules | /dashboard |
|---|---|---|---|---|
| FCP (ms) | 924 | 816 | 928 | 1128 |
| LCP (ms) | 924 | 816 | 928 | 1128 |
| hydrated — the bar answers (ms) | 3179 | 2401 | 3273 | 3267 |
| interactive — first «＋» click answered (ms) | 3240 | 2592 | 3434 | 3722 |
| main thread busy until hydrated (ms) | 432 | 400 | 424 | 354 |
| TBT-like: long tasks above 50 ms, FCP → hydrated (ms) | 172 | 226 | 164 | 72 |
| JS until hydrated (KB gz / files) | 351 / 25 | 236 / 19 | 266 / 20 | 233 / 17 |
| JS in all (KB gz / files) | 530 / 30 | 236 / 19 | 266 / 20 | 292 / 22 |
| fonts (files / KB) | 4 / 119 | 2 / 73 | 10 / 264 | 10 / 264 |
| document (KB gz) | 58 | 45 | 48 | 52 |
| all bytes (KB) | 1121 | 403 | 627 | 665 |
| CLS | 0.001 | 0 | 0.006 | 0.002 |

/office: poster 924 ms · first 3D frame 5503 ms (seen by the observer: 4736 ms) · full cast 9279 ms
bytes that had arrived at the first 3D frame (KB, median): total 741 · Document 58 · Image 9 · Font 119 · Stylesheet 31 · Script 508 · Fetch 16
long tasks from the first frame to the full cast (median): 12 tasks · longest 624 ms · sum 3256 ms
the map's notes (median, ms): effect 4104 · import-start 4121 · import-end 4122 · font 4123 · new-host 4123 · mount 4174 · init:env 4255 · init:home 4365 · init:screens 4368 · init:power 4368 · init:camera 4371 · init:packets-steam 4376 · init:outage-look 4376 · init:perf 4386 · first-modules 4386 · characters-stand-in 4437 · first-frame 4734 · mounted 4737 · poster-fading 4741 · people-start 4779 · init:rooms 5556 · poster-gone 6296 · cast-first 7081 · cast-full 9105
cast over time (middle run, ms → ready/total): 5503→0/13 · 7759→1/13 · 8230→4/13 · 9823→13/13

- /office: LCP element img[poster-light.webp].pointer-events-none
- /tasks: LCP element p.note «ما في مهام. ابدأ بأول مه»
- /rules: LCP element small «اضغط «قاعدة جديدة» واكتب»
- /dashboard: LCP element p.rounded-2xl «ما في أهداف لسا. اضغط «＋»
