# Physics validation

Output of `npx tsx --test tests/physics.test.ts` (raw: `tests/physics-results.json`). These checks are internal consistency and plausibility tests, **not** comparisons with instrumented measurements of real cars. Published 0–100 km/h figures for these cars vary with driver, load and tyres, so treat the times below as "in the right ballpark and in the right order".

| Measure | Result |
|---|---|
| Static load | 19 vehicles: 4 wheels in contact, total load within 5 % of weight |
| 0–100 km/h Peugeot 208 | 16.9 s |
| 0–100 km/h Peugeot 301 | 12.6 s |
| 0–100 km/h Dacia Sandero Stepway | 13.6 s |
| 0–100 km/h Renault Clio V | 13.7 s |
| 0–100 km/h Kia Picanto | 17.7 s |
| 0–100 km/h Hyundai i10 | 17.4 s |
| 0–100 km/h Dacia Logan | 20.6 s |
| 0–100 km/h Renault Symbol (taxi) | 13.0 s |
| 0–100 km/h Citroën C-Elysée | 14.2 s |
| 0–100 km/h Fiat Tipo | 17.0 s |
| 0–100 km/h VW Golf 8 | 12.0 s |
| 0–100 km/h Dacia Duster 4x4 | 16.2 s |
| 0–100 km/h Chery Tiggo 4 Pro | 13.5 s |
| 0–100 km/h Fiat Doblò Cargo | 11.8 s |
| 0–100 km/h Renault Kangoo | 14.4 s |
| 0–100 km/h Hyundai H-1 | 12.8 s |
| 0–100 km/h Toyota Hilux 4x4 | 12.4 s |
| 0–100 km/h Mercedes Sprinter | 16.8 s |
| 0–100 km/h Iveco Daily 35C14 | 16.5 s |
| 100–0 km/h dry | 41.5 m |
| 100–0 km/h wet | 58.2 m |
| 100–0 km/h gravel | 65.1 m |
| 100–0 km/h sand | 70.3 m |
| 100–0 km/h snow | 131.9 m |
| Front wheel locked fraction, ABS on | 0.00 |
| Front wheel locked fraction, ABS off | 0.67 |
| Lateral g dry / wet / dirt | 0.85 / 0.62 / 0.56 |
| Wet grass 0–36 km/h, AWD SUV / RWD pickup | 5.6 s / 6.5 s |
| Body roll, SUV / low sedan | 2.0° / 1.1° |
| Van drift in 18 m/s crosswind over 14 s | 12.23 m |

## Reading the table

- 0–100 times come from a standing start with the automatic gearbox and TCS on, one driver model; the diesel vans and the Logan are slow on purpose (they are slow in real life), the Golf and the 301 are quickest among the cars.
- Braking distances are g-limited by the surface friction table, so snow is roughly three times dry.
- **Crosswind drift is exaggerated** — 12 m over 14 s of an 18 m/s side wind on a Sprinter-sized van is more than a real one would drift. It is a gameplay tuning value, listed in KNOWN_LIMITATIONS.

What is *not* modelled: tyre deformation, belt/carcass dynamics, brake fade, differential temperature, engine thermal behaviour, manual clutch modulation, asymmetric trailer loading.
