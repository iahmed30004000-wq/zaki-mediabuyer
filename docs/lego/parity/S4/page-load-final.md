Slow phone (390×844 @2, 1.6 Mbps / 150 ms, CPU ×4, service worker block), 3 runs, median, label `final`, 2026-12-01T01:17:35.375Z

| metric | /office | /tasks | /rules | /dashboard | /tasks?v=timeline |
|---|---|---|---|---|---|
| FCP (ms) | 1068 | 780 | 916 | 1092 | 964 |
| LCP (ms) | 1068 | 780 | 916 | 1092 | 964 |
| hydrated — the bar answers (ms) | 2844 | 2392 | 3292 | 3243 | 2373 |
| interactive — first «＋» click answered (ms) | 3038 | 2581 | 3495 | 3676 | 2590 |
| main thread busy until hydrated (ms) | 525 | 433 | 466 | 369 | 403 |
| TBT-like: long tasks above 50 ms, FCP → hydrated (ms) | 248 | 257 | 223 | 100 | 229 |
| JS until hydrated (KB gz / files) | 325 / 23 | 236 / 19 | 266 / 20 | 223 / 17 | 236 / 19 |
| JS in all (KB gz / files) | 606 / 28 | 236 / 19 | 266 / 20 | 291 / 21 | 236 / 19 |
| fonts (files / KB) | 4 / 119 | 2 / 73 | 10 / 264 | 10 / 264 | 2 / 73 |
| document (KB gz) | 58 | 45 | 48 | 53 | 45 |
| all bytes (KB) | 1206 | 403 | 627 | 663 | 405 |
| CLS | 0.001 | 0.001 | 0.006 | 0.002 | 0 |

/office: poster 1068 ms · first 3D frame 6840 ms · full cast 10162 ms

- /office: LCP element img[poster-light.webp].pointer-events-none
- /tasks: LCP element p.note «ما في مهام. ابدأ بأول مه»
- /rules: LCP element small «اضغط «قاعدة جديدة» واكتب»
- /dashboard: LCP element p.rounded-2xl «ما في أهداف لسا. اضغط «＋»
- /tasks?v=timeline: LCP element p.note «ما في مهام. ابدأ بأول مه»
