Slow phone (390×844 @2, 1.6 Mbps / 150 ms, CPU ×4, service worker block), 3 runs, median, label `t3a-after`, 2026-12-02T15:40:09.485Z

| metric | /office | /tasks | /rules | /dashboard |
|---|---|---|---|---|
| FCP (ms) | 1256 | 832 | 876 | 1080 |
| LCP (ms) | 1256 | 832 | 876 | 1080 |
| hydrated — the bar answers (ms) | 4026 | 2309 | 3281 | 3197 |
| interactive — first «＋» click answered (ms) | 4224 | 2768 | 3409 | 3683 |
| main thread busy until hydrated (ms) | 1853 | 198 | 457 | 337 |
| TBT-like: long tasks above 50 ms, FCP → hydrated (ms) | 1431 | 73 | 123 | 85 |
| JS until hydrated (KB gz / files) | 516 / 27 | 235 / 18 | 266 / 20 | 233 / 17 |
| JS in all (KB gz / files) | 538 / 28 | 236 / 19 | 266 / 20 | 292 / 22 |
| fonts (files / KB) | 4 / 119 | 2 / 73 | 10 / 264 | 10 / 264 |
| document (KB gz) | 60 | 45 | 48 | 53 |
| all bytes (KB) | 1132 | 404 | 627 | 666 |
| CLS | 0.001 | 0 | 0.017 | 0.002 |

/office: poster 1256 ms · first 3D frame 3656 ms (seen by the observer: 2935 ms) · full cast 9162 ms
bytes that had arrived at the first 3D frame (KB, median): total 654 · Document 60 · Image 9 · Script 435 · Font 119 · Stylesheet 31
long tasks from the first frame to the full cast (median): 16 tasks · longest 716 ms · sum 4228 ms
the map's notes (median, ms): effect 2174 · font 2179 · new-host 2179 · mount 2183 · init:env 2283 · init:home 2409 · init:screens 2411 · init:power 2411 · init:camera 2417 · init:packets-steam 2422 · init:outage-look 2422 · init:perf 2422 · first-modules 2422 · characters-stand-in 2465 · renderer 2542 · attached 2584 · first-frame 2934 · mounted 2935 · poster-fading 2937 · adopt-start 4624 · adopted 4625 · resume 4625 · people-start 4653 · init:rooms 4962 · cast-first 6933 · cast-full 8672
cast over time (middle run, ms → ready/total): 2534→0/13 · 8233→11/13 · 8761→13/13

- /office: LCP element img[poster-light.webp].pointer-events-none
- /tasks: LCP element p.note «ما في مهام. ابدأ بأول مه»
- /rules: LCP element small «اضغط «قاعدة جديدة» واكتب»
- /dashboard: LCP element p.rounded-2xl «ما في أهداف لسا. اضغط «＋»
