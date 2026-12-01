Slow phone (390×844 @2, 1.6 Mbps / 150 ms, CPU ×4, service worker block), 3 runs, median, label `baseline`, 2026-12-01T15:25:25.280Z

| metric | /office | /tasks | /rules | /dashboard |
|---|---|---|---|---|
| FCP (ms) | 1116 | 844 | 1124 | 1004 |
| LCP (ms) | 1116 | 844 | 1124 | 1004 |
| hydrated — the bar answers (ms) | 2984 | 2398 | 3308 | 3173 |
| interactive — first «＋» click answered (ms) | 3221 | 2797 | 3532 | 3621 |
| main thread busy until hydrated (ms) | 673 | 514 | 610 | 468 |
| TBT-like: long tasks above 50 ms, FCP → hydrated (ms) | 253 | 301 | 299 | 105 |
| JS until hydrated (KB gz / files) | 325 / 23 | 236 / 19 | 266 / 20 | 236 / 17 |
| JS in all (KB gz / files) | 606 / 28 | 236 / 19 | 266 / 20 | 291 / 21 |
| fonts (files / KB) | 4 / 119 | 2 / 73 | 10 / 264 | 10 / 264 |
| document (KB gz) | 58 | 45 | 48 | 52 |
| all bytes (KB) | 1206 | 403 | 627 | 663 |
| CLS | 0 | 0 | 0.006 | 0.002 |

/office: poster 1116 ms · first 3D frame 7207 ms · full cast 10970 ms
bytes that had arrived at the first 3D frame (KB, median): total 901 · Document 58 · Image 9 · Font 119 · Stylesheet 31 · Script 606 · Fetch 16 · Other 62
long tasks from the first frame to the full cast (median): 9 tasks · longest 1089 ms · sum 3465 ms
cast over time (middle run, ms → ready/total): 7207→0/13 · 10456→13/13

- /office: LCP element img[poster-light.webp].pointer-events-none
- /tasks: LCP element p.note «ما في مهام. ابدأ بأول مه»
- /rules: LCP element small «اضغط «قاعدة جديدة» واكتب»
- /dashboard: LCP element p.rounded-2xl «ما في أهداف لسا. اضغط «＋»
