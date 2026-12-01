Slow phone (390×844 @2, 1.6 Mbps / 150 ms, CPU ×4, service worker block), 3 runs, median, label `baseline`, 2026-11-30T23:58:32.658Z

| metric | /office | /tasks | /rules | /dashboard | /tasks?v=timeline |
|---|---|---|---|---|---|
| FCP (ms) | 1564 | 1436 | 1520 | 1448 | 1456 |
| LCP (ms) | 1564 | 1436 | 1520 | 1448 | 1456 |
| hydrated — the bar answers (ms) | 4623 | 4185 | 4206 | 4123 | 4192 |
| interactive — first «＋» click answered (ms) | 4975 | 4382 | 4407 | 4422 | 4443 |
| main thread busy until hydrated (ms) | 677 | 513 | 568 | 647 | 583 |
| TBT-like: long tasks above 50 ms, FCP → hydrated (ms) | 388 | 297 | 284 | 391 | 374 |
| JS until hydrated (KB gz / files) | 401 / 27 | 328 / 25 | 341 / 24 | 368 / 26 | 328 / 25 |
| JS in all (KB gz / files) | 683 / 32 | 328 / 25 | 341 / 24 | 368 / 26 | 328 / 25 |
| fonts (files / KB) | 12 / 315 | 12 / 315 | 12 / 315 | 12 / 315 | 12 / 315 |
| document (KB gz) | 89 | 76 | 79 | 54 | 76 |
| all bytes (KB) | 1512 | 770 | 785 | 795 | 772 |
| CLS | 0 | 0 | 0.006 | 0.001 | 0 |

/office: poster 1564 ms · first 3D frame 8800 ms · full cast 12577 ms

- /office: LCP element img[poster-light.webp].pointer-events-none
- /tasks: LCP element h1 «المهام»
- /rules: LCP element p.gl-l «ما في أهداف لسا. اضغط «ه»
- /dashboard: LCP element p.rounded-2xl «ما في أهداف لسا. اضغط «＋»
- /tasks?v=timeline: LCP element h1 «المهام»
