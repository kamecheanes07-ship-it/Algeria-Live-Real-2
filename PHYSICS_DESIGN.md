# Physics design
Fixed 1/120 s step. Chassis: Rapier dynamic body with per-class mass and inertia. Four ray wheels against the analytic ground height.
- Suspension: spring + bump/rebound damper, bump stop, anti-roll bar.
- Tyres: simplified magic-formula curve with combined slip (normalised slip ratio and angle), load sensitivity, relaxation, temperature and wear factors.
- Drivetrain: torque curve, gears, final drive, automatic clutch slip, engine braking, rev limiter, FWD/RWD/AWD, viscous-style diff lock. Automatic or manual.
- Brakes: bias, handbrake, optional ABS; optional traction control.
- Aero drag relative to wind, including side force.
- Surfaces: friction dry/wet, rolling resistance, peak slip, roughness, dust, noise. Speed bumps and potholes modify the physical ground height (potholes are drawn as dark decals). Hydroplaning above about 80 km/h on standing water.
Approximations: gameplay assigns some road damage and speed bumps (not OSM data); lateral force is applied above the contact patch as a roll-centre stand-in; low-speed lateral force is clamped; no tyre deformation or manual clutch. This is **not** an automotive-grade tyre model.
