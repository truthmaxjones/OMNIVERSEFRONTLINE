# OmniVerse: FRONTLINE — Graphics Pipeline and Visual Benchmark

## Purpose

This document records the graphics improvements now in the runtime and defines a repeatable visual QA standard. It is not a claim that visual quality has been validated on a physical phone; browser and device captures are still required.

## Current graphics pipeline

- Three.js WebGL renderer with sRGB output and ACES filmic tone mapping.
- Separate PMREM reflection environments for outdoor gameplay and the indoor Character Workshop / Gunsmith Studio.
- PBR materials built from base color, bump/normal-style detail, and roughness maps.
- Adaptive procedural surface texture resolution: 512px on capable hardware, 384px on constrained Android-class devices (using device class / reported memory where available), 256px on detected software rendering, capped by the device's maximum texture size. Anisotropic filtering is budgeted separately for each tier.
- Procedural texture feature density scales with texture resolution so higher resolution does not simply enlarge the same sparse marks.
- A terrain detail atlas samples the appropriate procedural surface set at each world-space texel. Existing vertex colors continue to provide broad biome tint and transition shading.
- Weather wetness adjusts both roughness and base-material brightness for non-glass, non-water, non-drywall surfaces.
- Shadow-map allocation follows the selected shadow quality tier; high uses 2048px, medium 1024px, and low 512px (software rendering keeps shadows disabled).

## Material authoring standards

For every new hero or environment material:

1. Assign the correct color space: base color uses sRGB; roughness, bump, and normal data use linear/no-color space.
2. Use a believable texel scale. A scratch, pore, grain, or aggregate particle must not be oversized relative to the object.
3. Prefer geometry for silhouette changes and normal/bump detail for small surface relief.
4. Avoid obvious repetition, stretched UVs, excessive gloss, and overly strong bump values.
5. Use separate material definitions for metal, coated metal, polymer, rubber, wood, glass, skin, fabric, soil, mud, gravel, rock, concrete, asphalt, and water.
6. Use mipmaps and anisotropic filtering for oblique ground views; profile memory before raising hero texture sizes globally.
7. Weather should change roughness and reflectance in a controlled way rather than swapping to unrelated materials.

## Visual benchmark protocol

Use the existing Material Lab panels and the Gunsmith / Character Workshops as repeatable inspection locations. Keep the camera, lighting preset, distance, and graphics settings consistent when comparing before/after builds.

Capture the following views:

- Ground: grass/soil, mud, gravel, rock, asphalt, and concrete at close, medium, and distant ranges.
- Structures: wood, drywall, brick, painted metal, bare metal, and glass.
- Water: stream and pond under clear and overcast/rain conditions.
- Hero character: Cam face close-up, beard/mustache, eyes/glasses, hands, uniform, and full-body silhouette.
- Weapons: one close-up and one normal gameplay view per weapon; verify sight alignment and reload presentation separately.
- Lighting: outdoor day, dawn/dusk, overcast/rain, and indoor neutral studio.
- Motion: walk, jog, sprint, turn, crouch, prone, and weapon transitions.

Compare screenshots side-by-side. Reject changes that improve one close-up but cause severe repetition, aliasing, texture blur, lighting inconsistency, or performance regression elsewhere.

## Android performance gates

- Test on the actual target phone where possible; do not infer performance from desktop browser results.
- Record device, browser, screen resolution, quality settings, average FPS, 1% low if available, GPU/CPU frame time if available, memory behavior, and load time.
- Check for thermal throttling during a sustained 10-minute session.
- If memory or frame time regresses, lower distant LODs and texture budgets before reducing hero-asset quality.
- Keep software-rendering fallback conservative.
- Do not describe a device as validated until the user has run the build on that device.

## Known limitations / next graphics work

- The terrain atlas is a single biome-aware detail atlas, not a full multi-layer triplanar terrain shader. Its categorical surface sampling should be visually checked at biome boundaries.
- Procedural canvas textures improve surface variation but are not a substitute for licensed scanned material assets on hero close-ups.
- The outdoor PMREM is a neutral procedural sky reflection and is not regenerated for each weather/time-of-day preset.
- Real-time screen-space ambient occlusion and expensive screen-space reflections were intentionally not added because they require a separate profiling and post-processing decision for Android.
- Cam's facial geometry, beard strand representation, skeletal deformation, and animation remain separate hero-character workstreams; this graphics pass improves the shared rendering foundation rather than claiming those character systems are finished.
- Weapon model fidelity, ADS alignment, and reload choreography remain separate asset/animation validation tasks.

## Acceptance rule

A graphics change is complete only when the build passes its available automated checks and representative screenshots demonstrate a visible improvement without unacceptable regressions. Physical Android validation must be reported separately from code/build validation.
