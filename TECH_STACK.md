# Tech stack (exact versions pinned in package-lock.json)
- **Three.js (WebGL 2)**: small, direct control over draw calls and shaders, suits old GPUs. Babylon.js and PlayCanvas are capable alternatives; none were benchmarked here.
- **Rapier 3D**: rigid bodies, colliders, character controller. Wheels/tyres are custom so they can be tested and tuned.
- **No WebGPU**: the target GPU is unlikely to support it, and one WebGL path avoids a second renderer.
- Next.js App Router, React, Tailwind, Drizzle + PostgreSQL, gltf-transform, fbx2gltf, meshopt, sharp.
- Geographic rendering is custom (no map library).
