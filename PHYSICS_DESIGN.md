# Physics design
Fixed 1/120 s step. Chassis: Rapier dynamic body with per-class mass and inertia. Four ray wheels against the analytic ground height.
- Suspension: spring + bump/rebound damper, bump stop, anti-roll bar.
- Tyres: simplified magic-formula curve with combined slip (normalised slip ratio and angle), load sensitivity, relaxation, temperature and wear factors.
- Drivetrain: torque curve, gears, final drive, automatic clutch slip, engine braking, rev limiter, FWD/RWD/AWD, viscous-style diff lock. Automatic or manual.
- Brakes: bias, handbrake, optional ABS; optional traction control.
- Aero drag relative to wind, including side force.
- Surfaces: friction dry/wet, rolling resistance, peak slip, roughness, dust, noise. Speed bumps and potholes modify the physical ground height (potholes are drawn as dark decals). Hydroplaning above about 80 km/h on standing water.
## Trailers

A trailer is a second Rapier rigid body coupled to the car's tow ball with a spherical joint (contacts disabled between the two bodies so the coupling is the only link).
- Own axle suspension: two or four ray wheels with stiff springs, damping and travel; braked trailers add a brake force proportional to mass, unbraked ones only a token amount.
- Lateral grip at the trailer tyres is high on purpose — that is what stops sway; longitudinal rolling resistance and braking act at the contact patch.
- **Jockey wheel**: while uncoupled, a spring-damper under the coupler carries the drawbar and its tyre holds the trailer still, so a parked trailer stands level instead of tipping forward around its single axle (this was a real bug: it used to nose-dive into the ground).
- Tongue load is about 7 % of the trailer mass, capped by payload, and the mission system refuses to start if the combination exceeds the car's tow rating.
- Articulation angle is measured against the car; beyond ~86° the coupling breaks (jack-knife) and the trailer is released. Reversing a coupled trailer reproduces jack-knifing, which is tested.

## Batching and rendering cost

Body panels, wheels, rims and trim are merged per material (`mergeStatic`), sharing rim and disc materials, so a car is ~21 meshes and ~3.8k triangles instead of 45 meshes. All of it is derived from the published dimensions, which `tests/render.test.ts` asserts.

Approximations: gameplay assigns some road damage and speed bumps (not OSM data); lateral force is applied above the contact patch as a roll-centre stand-in; low-speed lateral force is clamped; no tyre deformation or manual clutch. Trailer cargo is symmetric and cannot shift. This is **not** an automotive-grade tyre model.
