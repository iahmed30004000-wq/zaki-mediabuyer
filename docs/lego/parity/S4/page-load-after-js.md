Slow phone (390×844 @2, 1.6 Mbps / 150 ms, CPU ×4, service worker block), 3 runs, median, label `after-js`, 2026-12-01T00:35:55.633Z

| metric | /office | /tasks | /rules | /dashboard | /tasks?v=timeline |
|---|---|---|---|---|---|
| FCP (ms) | 1596 | 1428 | 1548 | 1404 | 1424 |
| LCP (ms) | 1596 | 1428 | 1548 | 1404 | 1424 |
| hydrated — the bar answers (ms) | 4280 | 3826 | 3875 | 3925 | 3813 |
| interactive — first «＋» click answered (ms) | 4526 | 4032 | 4088 | 4116 | 4017 |
| main thread busy until hydrated (ms) | 613 | 416 | 504 | 495 | 407 |
| TBT-like: long tasks above 50 ms, FCP → hydrated (ms) | 309 | 250 | 245 | 256 | 249 |
| JS until hydrated (KB gz / files) | 324 / 23 | 236 / 19 | 266 / 20 | 290 / 21 | 236 / 19 |
| JS in all (KB gz / files) | 606 / 28 | 236 / 19 | 266 / 20 | 290 / 21 | 236 / 19 |
| fonts (files / KB) | 12 / 315 | 12 / 315 | 12 / 315 | 12 / 315 | 12 / 315 |
| document (KB gz) | 89 | 75 | 79 | 54 | 75 |
| all bytes (KB) | 1432 | 676 | 707 | 715 | 677 |
| CLS | 0 | 0 | 0.006 | 0.001 | 0 |

/office: poster 1596 ms · first 3D frame 8400 ms · full cast 12048 ms

- /office: LCP element img[poster-light.webp].pointer-events-none
- /tasks: LCP element h1 «المهام»
- /rules: LCP element p.gl-l «ما في أهداف لسا. اضغط «ه»
- /dashboard: LCP element p.rounded-2xl «ما في أهداف لسا. اضغط «＋»
- /tasks?v=timeline: LCP element h1 «المهام»
