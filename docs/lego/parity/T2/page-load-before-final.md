Slow phone (390×844 @2, 1.6 Mbps / 150 ms, CPU ×4, service worker block), 3 runs, median, label `before-final`, 2026-12-01T16:15:05.166Z

| metric | /office | /tasks | /rules | /dashboard |
|---|---|---|---|---|
| FCP (ms) | 1000 | 804 | 952 | 1148 |
| LCP (ms) | 1000 | 804 | 952 | 1148 |
| hydrated — the bar answers (ms) | 2915 | 2407 | 3341 | 3202 |
| interactive — first «＋» click answered (ms) | 3166 | 2764 | 3517 | 3715 |
| main thread busy until hydrated (ms) | 554 | 425 | 609 | 400 |
| TBT-like: long tasks above 50 ms, FCP → hydrated (ms) | 237 | 216 | 205 | 104 |
| JS until hydrated (KB gz / files) | 325 / 23 | 236 / 19 | 266 / 20 | 222 / 16 |
| JS in all (KB gz / files) | 606 / 28 | 236 / 19 | 266 / 20 | 291 / 21 |
| fonts (files / KB) | 4 / 119 | 2 / 73 | 10 / 264 | 10 / 264 |
| document (KB gz) | 58 | 45 | 48 | 52 |
| all bytes (KB) | 1206 | 403 | 627 | 662 |
| CLS | 0.001 | 0.001 | 0.017 | 0.002 |

/office: poster 1000 ms · first 3D frame 7027 ms (seen by the observer: 6159 ms) · full cast 10330 ms
bytes that had arrived at the first 3D frame (KB, median): total 901 · Document 58 · Image 9 · Font 119 · Stylesheet 31 · Script 606 · Fetch 16 · Other 62
long tasks from the first frame to the full cast (median): 9 tasks · longest 1011 ms · sum 3082 ms
the map's notes (median, ms): effect 4529 · import-start 4553 · import-end 5389 · font 5389 · new-host 5401 · mount 5461 · init:env 5548 · init:home 5674 · init:screens 5676 · init:power 5676 · init:camera 5681 · init:packets-steam 5686 · init:outage-look 5686 · init:perf 5704 · first-modules 5704 · characters-stand-in 5854 · first-frame 6157 · mounted 6162 · poster-fading 6168 · init:rooms 7089 · poster-gone 7970
cast over time (middle run, ms → ready/total): 7027→0/13 · 10330→13/13

- /office: LCP element img[poster-light.webp].pointer-events-none
- /tasks: LCP element p.note «ما في مهام. ابدأ بأول مه»
- /rules: LCP element small «اضغط «قاعدة جديدة» واكتب»
- /dashboard: LCP element p.rounded-2xl «ما في أهداف لسا. اضغط «＋»
