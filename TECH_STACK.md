# Tech stack (exact versions pinned in package-lock.json)
- **Three.js (WebGL 2)**: small, direct control over draw calls and shaders, suits old GPUs. Babylon.js and PlayCanvas are capable alternatives; none were benchmarked here.
- **Rapier 3D**: rigid bodies, colliders, character controller. Wheels/tyres are custom so they can be tested and tuned.
- **No WebGPU**: the target GPU is unlikely to support it, and one WebGL path avoids a second renderer.
- Next.js App Router, React, Tailwind, Drizzle + PostgreSQL (optional cache), gltf-transform, fbx2gltf, meshopt, sharp (the last four only for the optional asset pack).
- **No art dependencies at runtime**: cars, trailers, characters, animals, props and textures are generated in code, so there is no loader, no model budget and no licensing coupling.
- Geographic rendering is custom (no map library).
