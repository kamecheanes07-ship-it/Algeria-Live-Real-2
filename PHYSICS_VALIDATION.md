# Physics validation
Simulation output from `npx tsx --test tests/physics.test.ts`. These check internal consistency and plausibility; they are not comparisons with measurements of real vehicles.

| Measure | Result |
|---|---|
| Static load | all 7 vehicles: 4 wheels in contact, total load within 5 % of weight |
| 0-100 km/h citadine | 15.3 s |
| 0-100 km/h berline | 13.3 s |
| 0-100 km/h sport | 8.5 s |
| 0-100 km/h suv | 12.2 s |
| 0-100 km/h fourgon | 17.8 s |
| 0-100 km/h pickup | 13.5 s |
| 0-100 km/h concept | 5.7 s |
| 100-0 km/h dry | 41.9 m |
| 100-0 km/h wet | 58.6 m |
| 100-0 km/h gravel | 65.5 m |
| 100-0 km/h sand | 70.8 m |
| 100-0 km/h snow | 133.3 m |
| front wheel locked fraction, ABS on | 0.00 |
| front wheel locked fraction, ABS off | 0.63 |
| lateral g dry / wet / dirt | 0.86 / 0.62 / 0.56 |
| wet grass 0-36 km/h AWD suv / RWD pickup | 5.7 s / 17.4 s |
| body roll SUV / sports sedan | 2.6° / 0.9° |
| van drift in 18 m/s crosswind over 14 s | 4.72 m |
