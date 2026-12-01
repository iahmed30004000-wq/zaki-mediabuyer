Slow phone (390×844 @2, 1.6 Mbps / 150 ms, CPU ×4, service worker block), 3 runs, median, label `after-fonts`, 2026-12-01T01:06:43.160Z

| metric | /office | /tasks | /rules | /dashboard | /tasks?v=timeline |
|---|---|---|---|---|---|
| FCP (ms) | 956 | 848 | 1044 | 968 | 856 |
| LCP (ms) | 1624 | 884 | 1468 | 968 | 1204 |
| hydrated — the bar answers (ms) | 2997 | 2492 | 3439 | 3252 | 2549 |
| interactive — first «＋» click answered (ms) | 3215 | 2712 | 3615 | 3707 | 2773 |
| main thread busy until hydrated (ms) | 474 | 468 | 423 | 376 | 439 |
| TBT-like: long tasks above 50 ms, FCP → hydrated (ms) | 294 | 274 | 228 | 85 | 261 |
| JS until hydrated (KB gz / files) | 324 / 23 | 236 / 19 | 266 / 20 | 238 / 18 | 236 / 19 |
| JS in all (KB gz / files) | 606 / 28 | 236 / 19 | 266 / 20 | 290 / 21 | 236 / 19 |
| fonts (files / KB) | 4 / 119 | 2 / 73 | 10 / 264 | 10 / 264 | 2 / 73 |
| document (KB gz) | 87 | 73 | 77 | 53 | 74 |
| all bytes (KB) | 1235 | 432 | 655 | 663 | 434 |
| CLS | 0 | 0.001 | 0.007 | 0.002 | 0 |

/office: poster 1624 ms · first 3D frame 7258 ms · full cast 11166 ms

- /office: LCP element img[poster-light.webp].pointer-events-none
- /tasks: LCP element p.note «ما في مهام. ابدأ بأول مه»
- /rules: LCP element p.gl-l «ما في أهداف لسا. اضغط «ه»
- /dashboard: LCP element p.rounded-2xl «ما في أهداف لسا. اضغط «＋»
- /tasks?v=timeline: LCP element h1 «المهام»
