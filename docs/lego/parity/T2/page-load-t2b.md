Slow phone (390×844 @2, 1.6 Mbps / 150 ms, CPU ×4, service worker block), 3 runs, median, label `t2b`, 2026-12-01T15:51:22.610Z

| metric | /office |
|---|---|
| FCP (ms) | 944 |
| LCP (ms) | 1092 |
| hydrated — the bar answers (ms) | 2842 |
| interactive — first «＋» click answered (ms) | 3040 |
| main thread busy until hydrated (ms) | 491 |
| TBT-like: long tasks above 50 ms, FCP → hydrated (ms) | 244 |
| JS until hydrated (KB gz / files) | 325 / 23 |
| JS in all (KB gz / files) | 604 / 28 |
| fonts (files / KB) | 4 / 119 |
| document (KB gz) | 58 |
| all bytes (KB) | 1195 |
| CLS | 0.001 |

/office: poster 1092 ms · first 3D frame 6801 ms (seen by the observer: 5934 ms) · full cast 10798 ms
bytes that had arrived at the first 3D frame (KB, median): total 837 · Document 58 · Image 9 · Font 119 · Stylesheet 31 · Script 604 · Fetch 16
long tasks from the first frame to the full cast (median): 12 tasks · longest 834 ms · sum 3658 ms
the map's notes (median, ms): effect 4324 · import-start 4342 · import-end 5231 · font 5231 · new-host 5231 · mount 5277 · init:env 5385 · init:home 5536 · init:screens 5539 · init:power 5540 · init:camera 5543 · init:packets-steam 5549 · init:outage-look 5549 · init:perf 5565 · first-modules 5565 · characters-stand-in 5626 · first-frame 5931 · mounted 5935 · poster-fading 5941 · people-start 5983 · init:rooms 6852 · poster-gone 7566 · cast-first 8062 · cast-full 10797
cast over time (middle run, ms → ready/total): 6801→0/13 · 9097→2/13 · 10088→12/13 · 10569→13/13

- /office: LCP element img[poster-light.webp].pointer-events-none
