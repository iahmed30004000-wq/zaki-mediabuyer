Slow phone (390×844 @2, 1.6 Mbps / 150 ms, CPU ×4, service worker block), 3 runs, median, label `t2a`, 2026-12-01T15:35:32.613Z

| metric | /office |
|---|---|
| FCP (ms) | 964 |
| LCP (ms) | 964 |
| hydrated — the bar answers (ms) | 2863 |
| interactive — first «＋» click answered (ms) | 3065 |
| main thread busy until hydrated (ms) | 551 |
| TBT-like: long tasks above 50 ms, FCP → hydrated (ms) | 228 |
| JS until hydrated (KB gz / files) | 325 / 23 |
| JS in all (KB gz / files) | 606 / 28 |
| fonts (files / KB) | 4 / 119 |
| document (KB gz) | 58 |
| all bytes (KB) | 1197 |
| CLS | 0.001 |

/office: poster 964 ms · first 3D frame 7280 ms · full cast 11076 ms
bytes that had arrived at the first 3D frame (KB, median): total 1195 · Document 58 · Image 9 · Font 119 · Stylesheet 31 · Script 606 · Fetch 16 · Other 356
long tasks from the first frame to the full cast (median): 9 tasks · longest 972 ms · sum 3648 ms
cast over time (middle run, ms → ready/total): 7280→0/13 · 10740→13/13

- /office: LCP element img[poster-light.webp].pointer-events-none
