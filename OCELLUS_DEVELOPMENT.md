# x0XP Ocellus Trainer — Phase 4 trainer

This is an **original Ocellus Phase 4 implementation built on the existing Sol Heredit Trainer's OSRS SDK framework**. Sol's boss class, arena and combat scripts are not imported.

Development branch: `colosseum` (the default branch). Sol and Ocellus build together from one checkout and publish via a single GitHub Pages workflow.

## Present implementation

- OSRS SDK movement, prayer, inventory, equipment, 3D rendering and attackable boss
- Ocellus NPC 16677, Void Rift NPC 16678, using OpenRS2 OSRS cache 2746
- Phase 4's triangular 84-tile platform, 3x3 boss and 5x5 inner square
- 8-tick lead-in and repeating 60-tick phases: 22 inner, 9 transition, 20 outer, 9 transition
- Lifeforce drains, delayed recoverable fragments, floor hazards, targeted explosion marks, prayer-switch specials and attackable rifts that detonate after 30 ticks
- Session-only attempt details: fight time, Ocellus HP, dodge/prayer success and rifts, with a manual Reset
- x0XP dark/gold controls and visual appearance borrowed from the Sol trainer, including LoadoutManager and Advanced settings

**This is an experimental Phase 4 prototype, not a verified full fight.** Phases 1–3 have **not** been implemented. Timing and interaction rules are derived from publicly documented fight logs and community research, and still require actual gameplay calibration. Native cache models, spot animations, hitsplats and recovered arena geometry are used throughout Phase 4. Final client postprocessing and some phase-specific scenery remain approximate. Normal attempts use fresh seeds; the loopback-only smoke harness uses seed 42 for reproducible verification.

## Separation

The Ocellus code is in `src/ocellus/`. `TRAINER_VARIANT=ocellus` selects the Ocellus entrypoint, HTML and ES2019 TypeScript profile. Sol keeps its default entrypoint, HTML and ES5 build target. Both live on `colosseum`, compiled with their respective SDK/cache profiles and deployed as one site.

## Development

Use Node.js 22, the OSRS 2746 asset cache, and the TFA-compatible pinned SDK and cache-reader forks (the same pins used by ArchiveOcellusTrainer). The old Sol development SDK cannot decode these newer assets.

```bash
OSRS_SDK_REPO=https://github.com/Julian-Dasilva/osrs-sdk.git \
OSRS_SDK_COMMIT=9995966c094c4cd18ab8b05038c9890ab95a189f \
OSRS_CACHE_READER_REPO=https://github.com/Julian-Dasilva/osrscachereader.git \
OSRS_CACHE_READER_COMMIT=8ba9131f1afd1193e7c6180db5a895ffe9e21fa8 \
NETLIFY_CACHE_DIR=/tmp/ocellus-prototype-cache \
bash scripts/build-ocellus.sh

# Serve the generated dist directory; do not open index.html via file://
python3 -m http.server 8000 --directory dist
# opens on http://127.0.0.1:8000/
```

The single GitHub Pages workflow first preserves the Sol build, then compiles Ocellus from the same checkout, runs the Chromium smoke test, and publishes Sol under `/ColosseumTrainer/` and Ocellus under `/ColosseumTrainer/ocellus/`.

### Checks

```bash
npm test -- --runInBand
npx tsc --noEmit --skipLibCheck
```

The deterministic `src/ocellus/tests/Phase4.test.ts` suite checks the geometry, cycle boundaries, event timing, damage, rifts and orb placement. Existing Sol tests must still pass.

## Research and attribution

- Built on `x0XP/ColosseumTrainer`, itself a GPL-licensed derivative of `Supalosa/ColosseumTrainer`.
- Encounter rules were independently written with reference to `Julian-Dasilva/ArchiveOcellusTrainer` (GPL-3.0), especially its `src/content/ocellus/js/OcellusTimings.ts`, sourced from 2026-10-23 RuneLite fight logs and community VODs.
- The Ocellus reference is a **research source**, not an imported runtime dependency. Attribution is retained here.
- OSRS and game assets belong to Jagex. This is an unofficial fan project.

## Native map recovery

Cache 2746 (OSRS revision 241) uses the newer unnamed map index. The older reader's named m/l lookup does not establish that the map is absent. The build now attempts group 16472 directly (file 0 terrain, file 1 locations), following RuneLite's RegionLoader layout, and retains a plane-1 scene audit with original heights, object placements, models and floor definitions if decoding succeeds. The extraction succeeded: 306 tiles and 52 placements in the audited window. Objects 62894 and 62895 are placed at plane-1 local (40,32) (trainer 8,8), using models 62357 and 62739 respectively, with native sequence 10772 on the second object and offsetHeight -64 on both. The trainer now uses these exact static fixtures rather than a generic fire. The static native rock objects 62924/62925/62928 (models 62274/62275/62277) are extracted at their exact map anchors. Their opaque, untextured triangles are clipped to the surviving footprint with a narrow decorative margin and kept below the floor plane. Native face colours are retained with an approximate abyss fade. The original reconstructed cliff is inset behind them as backing; the original upper rock faces from models 62274, 62275 and 62277 cover all 84 playable tiles at a common native altitude of -1/128 tile. Their packed-HSL face colours are baked at 64 samples per tile and mapped onto the existing single floor mesh, replacing the reconstructed checkerboard in 3D. The raised curb now uses the three original models' clipped upper and vertical faces in the 29 visual walkway tiles, replacing rectangular caps and preserving partial outer edges. Its face colours are cache-derived but full client lighting remains approximate. The 2D floor uses the same baked native texture. Recessed cliff backing and the placement of the dynamic hanging censer remain reconstructed. Full client lighting is not yet reproduced. This intentionally does not draw the intact, pre-collapse map over the playable phase.

## Pending work

1. Validate Phase 4 timing, pray-at-impact and collision accuracy in actual browser play.
2. Verify remaining reconstructed scenery and dynamic animation details against live footage.
3. Add separately verified Phases 1–3 and transitions.
4. Continue validating OSRS 2746 assets and deploy tested improvements from the default `colosseum` branch.

### Native floor edge handling

The first 64-sample/tile extraction rejected raised curb-lip samples along the east wall. Floor baking now selects only native faces at the verified flat elevation, and counts any nearest-colour extension within the same tile where the cache lip occludes the underlay. The build rejects tiles with less than half verified flat coverage and total fallback above 10%. The north ledge contributes its own original foundation facets; recessed backing uses a matching darker palette. Collision and phase timings are unchanged.

### Cache object lighting and flood presentation

The original rock definitions use ambient 20 and contrast 1750. The extraction now applies the pinned SDK scene-lighting convention (ambient 64 + definition ambient, contrast 768 + definition contrast, directional light -50/-10/-50). Smooth and flat face normals produce individual lit RGB vertices; clipping interpolates those colours in linear RGB. The 64-sample-per-tile native floor texture is baked with the same lighting, and both 2D and 3D consume it. This does not certify the live RuneScape client's final postprocessing or the exact post-collapse texture UVs.

Texture 215 is preserved untouched for original models. A separate flood-only image uses its six original star clusters per tile, with a palette calibrated to the reference footage's #1e2529 background and #babcc2 stars. The 2D overlay priority matches the 3D ordering (marks/orbs above flood, flood above permanent holes).

### Attempt feedback and asset lifecycle

Normal resets vary deterministic encounter patterns through a fresh seed. Live and final attempt metrics share one calculation. Native ground effects use the encounter clock rather than wall time, and the impact mark is retained on its impact tick even if a render frame is skipped. The compiled asset audit checks all 16 encounter spot sequences, including their decoded frame counts, duration, scale and sound references. Only four verified unavailable source sounds (12812, 12813, 12815, 12826) are tolerated by the frame sound patch.

The native floor bake contains 344,064 playable-floor pixels, with zero fallback or extended pixels in the verified cache-2746 extraction. Only the 24 substantially covered walkway cells (at least 80% native surface coverage) contribute recessed cliff backing; five thin original edge fragments remain visible as native geometry without a full-tile artificial cliff. Native foundation and curb payloads are cached on the CPU across resets, while each attempt owns and disposes its own GPU meshes. Failed network requests remain retryable. Collision and all 84 playable tiles are unchanged.

### Defence and stat-drain protection

The 21 October 2026 Fractured Archive hotfix sets a minimum of 60% of base Defence for Ocellus, or 150 from his base 250. The Ocellus-only landing guard clamps after each weapon callback, including successive hits. Deflected attacks retain the SDK's impact visuals but do not apply combat-stat drains. The existing Phase 4 stat persistence and unverified reflection behaviour are unchanged. The final-phase stat reset rule is not confirmed by the reference, so no artificial reset is added.

The 28 October 2026 post-release update additionally capped offensive-stat reduction at 50%. The per-hit guard now enforces that floor on Attack, Strength, Ranged and Magic, rounding fractional minima upward. The OSRS Wiki Demon attribute listing reports Ocellus at 80% demonbane effectiveness, so the boss supplies that multiplier to the SDK weapon formulas rather than inheriting its non-demon default. No stat reset is added: the same October update removed Defence restoration between P3 quadrants. The Phase 4 warning audio volume was also increased in that patch, but the exact client gain is not published.
Sources: https://oldschool.runescape.wiki/w/Demon_(attribute), https://beta.osrs.cloud/news/halloween-event-2026-tfa-tweaks--more

### Phase-specific movement obstruction

The reference trainer's 23 October community report describes the boss's 3×3 footprint as movement-blocking only during the outer void. This is provisional, not established by combat logs. Existing nine logical floor entities supply movement-only collision in that stage; they remain visible floor and do not block projectile line of sight. Movement before the NPC turn uses the upcoming mechanic tick. Players already under Ocellus can leave normally, with no forced teleport or trap; this escape behavior is a trainer safeguard pending game confirmation. All other stages and Sol are unchanged.

### Reset rendering and image lifetime

The 319349d browser trace confirmed the outer-void nine-tile footprint route and tick-59 clearance. Its deployment was blocked by a reset probe reading an empty frame (0 actors, 0 calls) before WebGL reconciliation. The probe now runs after the verified normal-input dodge at tick 18, rather than before it. The arena image decoder shares CPU-side floor and flood images with 2D/3D consumers and successive attempts; each arena retains separate GPU texture ownership. Browser checks require one request for each geometry and image asset. This is a resource-lifetime improvement, not a measured FPS gain.

### Projectile landing frame

The SDK boss incoming queue executes before the same tick's encounter presentation. Using the last published frame delayed the 60% explosion damage reduction by one tick. A scoped landing-frame accessor now uses the upcoming simulator tick only within the boss's actual incoming-hit queue. Attack-launch deflection and other presentation timing are unchanged. Regression cases cover the first mark, sixth impact and first unmitigated tick of both voids, plus the next cycle. The 60% value remains the previously selected community approximation, not a verified weapon-specific formula.

### Long encounter regression

A deterministic test-only ten-cycle stress replay checks 608 mechanic ticks for each of five seeds (including 32-bit limits), using independent sampled player positions and HP inputs. It verifies 120 explosions, 20 transitions, 20 fragments and the 2/3/4/5 capped rift sequence per replay, exact resource accounting, one group detonation hit, safe spawn tiles, bounded active state, snapshot isolation and repeatability. This is not an unassisted in-browser kill or a claim that team-derived solo damage and timing values have been confirmed.

### Native minimap and 2D visual consistency

The native top-surface report is baked into a separate transparent 224×208 PNG containing both the playable floor and recovered curb fragments. The Ocellus-only SDK map hook draws that artwork at four pixels per tile, centered on the player, with a rotating map and fixed interface mask, and visible NPC markers. No future hazard or safe-tile markers are added. This is cache-derived artwork, not a verified replica of the live client's minimap settings or colours.

The legacy SDK 2D viewport draws entities into a world-space canvas without translating to each entity origin. Previously the Ocellus tile override drew each tile at (0,0). Tiles now use their real world-space pixel destinations, including hazard overlays. The top-surface artwork supplies the missing 2D curb background, and the 2D active flood uses the same derived texture as 3D. All five decoded geometry/image assets remain shared across attempts; the combat grid and 3D rendering are unchanged. Production browser checks validate the minimap pixels and asset requests. The visual tracker is maintained in [OCELLUS_VISUAL_PROGRESS.md](OCELLUS_VISUAL_PROGRESS.md).

### Consolidated camera, assets, and presentation pass

The starting pitch and spawn view retain the calibrated values. The focal bias is now bounded to 1.25 tiles toward the centre of Ocellus's 3×3 footprint, instead of always facing south of the player. This is a trainer framing choice, not a measured RuneLite camera match. Native arena mesh validation now checks source order, metadata, face counts, colours, and world bounds before the shared cache accepts data. Each attempt still owns and disposes its GPU resources. Native floor effects use logical 600 ms encounter ticks so adjusted training speed does not distort their sequence age. Rewinding clears their previous playback instances. Healing hitsplats reuse unoccupied native SDK locations. Build checkout and revision markers distinguish the source used by each unified Pages deployment.

### Rendered evidence and original fixture lighting

The successful 7135525 deployment's retained tick-17 and tick-33 screenshots show the purple hanging censer and supporting fixtures; the tick-82 image shows the levitating boss and a living rift. The remaining visual problem at spawn was the large centre-aligned boss bar obscuring the raised model. The Ocellus SDK patch relocates that same bar to the left. This is a visibility choice and not evidence of exact game HUD placement.

The retained native region report gives model 62357 (loc 62894, shape 22, orientation 3, ambient 20, contrast 500) and model 62739 (loc 62895, shape 10, orientation 1, ambient 70, contrast 1750). The pinned raw-model asset adapter normally exports both with actor lighting. The Ocellus-only patch reads the actual object definition and uses its cache object light, transformed into the raw model's local orientation; other model exports are unchanged. The source revision and requested/observed screenshot ticks are retained alongside the visual artifact.

### Player-follow camera correction (24 November)

User clarified that the camera should follow the player, not Ocellus. This supersedes all prior boss-relative framing choices. The Ocellus-specific SDK camera patch now changes only the starting pitch. Initialisation, per-client-tick following, interpolation, projection, reset, zoom and rotation remain the original pinned SDK implementation. No automatic boss tracking or HUD-relative camera translation is added.

### Visual pass after player-follow correction

Remove the finite abyss mesh seen as a horizontal dark seam in the user's screenshot. A uniform scene background supplies the same dark colour at every camera angle and zoom. The player-follow camera, rotation, zoom and projection are unchanged. Join the void glow strips at their polygon corners; preserve the original edge and .18-tile inward thickness, including diagonal wall segments. Native flood texture uses nearest magnification and mipmapped minification. The current frame of an already-loaded cache instanced model is submitted synchronously, instead of waiting until after WebGL render; cold pools remain asynchronous. The original shipped head icons are all 25×25 pixels. Render those pixels without upscaling and do not retain combat curses or rift charge indicators on dying NPCs. The optional 2D fallback composes separate ground and symbolic markers; no changes to 3D effect identities or encounter mechanics.

Compiled native actor audit: the successful 7daca07 Pages bundle supplies the pinned geometry counts, NPC scale, sequence lengths and frame counts. New build checks compare actual OSRB payloads, require all visible loadout meshes and shared player pose data, and reject broken indices, colours, UVs and missing textures. The late-spawning Rift's original decoded payload and native frame sounds are warmed in the temporary Ocellus viewport before the fight; no hidden NPC is added to the world.

### Native presentation timing and raster pass

The Ocellus-specific pinned SDK supports an optional absolute spot-animation clock for the three floor-effect actors, including the first render after asynchronous instance allocation. Other models retain their normal time source. The minimap reads the original player's interpolated position on live draws and retains a fixed interface mask; diagnostics may still draw exact tile positions. Rift charge uses integer pixels and restores canvas fill state. Floor texture mipmaps are a rendering-quality choice to reduce distant shimmer, not a measured game-client match. No camera changes or combat-rule changes.

### Posed transparency and complete phase captures

The e91edcf Pages artifact was decoded independently: 62739/10772 begins opaque but all 64 posed frames change alpha (474 vertices). 4306/14910 and 16678/14898 also begin opaque and each changes 504 vertices across ten frames. The instanced SDK now creates its material after posing and chooses transparency from actual posed alpha values. Opaque-only geometry remains in the opaque queue. This does not change the non-instanced NPC renderer, which already enables cache alpha. The browser evidence now also captures the active outer void and cleared floor with requested/observed ticks, stage and local player/orb positions.

### Attached spot graphics

The deployed cache 2746 payloads for death crack 4276, Rift burst 4306 and the three transition tells contain texture 215. The non-instanced SDK was discarding those UVs and textures when building attached graphics. The Ocellus-specific patch restores them without altering native geometry or triangle priority order, and excludes textured faces from the existing dark-core recolour. Each tell has 144 textured triangles and 33 ordered draw runs; the original face colour 4 is shared by 888 plain and 432 textured vertices. Transparent fragments are alpha tested and animated effects are not culled against their bind-pose bounds. Exact client blending and final rendered comparison remain outstanding.

### Actor presentation lifecycle

Prevent stale asynchronous models from reattaching after a reset and preserve attached graphics when a cached draw skips animation recomputation. Native animated meshes are not culled using their unanimated bounding sphere. Add browser evidence for the original transition texture material and the active posed boss/player meshes after reset. The ten visible item meshes in the reference bundle have one skin assignment per vertex, and this now becomes a build invariant. No equipment defaults, gameplay or camera controls were changed.

### Native texture sampling

Restore repeating UV semantics and the correct display RGB input colour space for the cache model textures in the Ocellus-only SDK checkout. The original death crack 4276 includes 255 out-of-range UV components. Clamping these stretches edge pixels rather than repeating the star texture. Preserve nearest texels close up; enable mip filtering at a distance. The browser material probe now checks texture dimensions, sRGB and both wrap axes. These are renderer corrections, not new combat mechanics or camera changes.

### Continuous mature-fragment animation

The mature native 4310 graphic now retains a single instanced actor throughout its 32-client-cycle repetitions. Its absolute encounter age drives native looping and the per-instance sound cursor; formation, departure and explosion still terminate at their original duration. No combat or camera changes. Production verification pending.

### Shared 2D void rim and foreground order

The top-down fallback now draws the entire ground first, including the three native diagonal halves, then a joined gradient strip using the same rim colour, depth and topology as the reconstructed 3D border. Transient hole, mark and fragment symbols are drawn last; they cannot be overwritten by a neighbouring ground tile. The 2D appearance is a training fallback, not a native cache-graphic reproduction. No collision, timing or camera changes.

The continuous-fragment browser regression spans the outer void and cleared floor at ticks 51 and 59, comparing the live model identity, slot, elapsed age and cue key. This fixture is local CI only; no live gameplay instrumentation is enabled. Previous c3339f4 production render proofs passed.

### Actor material and placement presentation

Native actor material groups follow the actual triangle index buffer. Attached graphics have their local placement updated each render, even on cached animation frames. Cache RGB is converted only when the recolour changes, but native alpha is updated each sampled frame. These changes preserve the previous world-to-local placement formula, animation IDs and camera behaviour. Production validation pending.

Newly loaded actor meshes now present the first native pose before their first client cycle. The render-only path preserves any active one-shot and neither advances the animation clock nor consumes a client tick. This prevents the bind pose being displayed during a mesh load or equipment replacement. Production confirmation pending.

### NPC raster and cold instance submission

Boss and Rift health bars share integer raster baselines with their charge bars, retaining the existing palette and health scale. Cold asynchronous instance draws discard obsolete presentation requests. Camera and gameplay unchanged.

### Native floor mipmap sampling

The 84-tile source raster remains unchanged and transparent outside the original footprint. A separate 896×832 3D sampling image extends the nearest verified opaque texel into unused space, preventing black transparent texels from contaminating mipmaps. The actual stone mesh and collision footprint remain unchanged. Chromium checks every native pixel against the original image. No camera changes.

### Instanced native geometry presentation

Correct texture membership for indexed instanced geometry. Share invariant UV data and convert baked RGB only once per pool; retain independent alpha arrays per pose. Remove unused normals from unlit cache materials. Instance count now tracks each frame's highest occupied slot, including when an actor leaves that frame. Browser proof checks live fragment frame counts and absence of unused normal attributes. No combat, camera or native animation timing changes. GPU performance benefits remain unmeasured.

### Stable native hitsplat placement

The original four damage/miss/healing positions are retained. Reserve surviving slots before assigning new ones, resolve duplicate or invalid offsets, and retain the existing four-hit cap and delay filtering. This prevents overlapping numbers when incoming projectiles arrive in a different list order. The Ocellus-specific SDK patch leaves the Sol build untouched.

### Synchronous preloaded native effects

Preloaded model pools are indexed by the resolved cache bundle and can allocate a native actor immediately on its first draw. A new cache configuration never uses another bundle's pool. Cold loading and the latest-draw guard remain intact, failed pools are removed for retry, and destroyed actors cannot claim a slot. Chromium verifies that the mature fragment used the synchronous prepared path. Camera and combat rules unchanged.

### Responsive trainer controls and attempt presentation

The Ocellus sidebar uses the shared compact breakpoints for both width and flex-basis. Existing defence counts gain compact, decorative progress tracks only after an attempt exists. The final recovery breakdown displays existing recovered/drained HP and expired fragments without changing their calculation. All percentages are presentation-only and clamped, and missing denominators remain unscored. Narrow game chat reserves the native HUD column. Desktop sizing is checked in the Chromium harness; compact visual verification remains pending. No new gameplay hints or camera changes.

### Restore original transition core lighting

Decoded all three transition payloads from the successfully deployed 2f718f2 Pages bundle. Each has 888 untextured colour-4 vertices: 540 at #090707, 336 at #0c0a0a and 12 at #0f0e0e. The 432 textured vertices use texture 215 and retain their native light tint. Remove the obsolete synthetic #020203 recolour now that the original textures are rendered. Compiled asset and live browser checks enforce the original untextured RGB distribution. Final rendered comparison remains outstanding.

### Native overhead presentation and stable healing

Use the pinned SDK's existing client integer projection for overhead UI rather than the generic rounded projection. Camera, model projection and picking remain unchanged. Preserve each boss healsplat's assigned position until expiration or an actual damage-slot conflict; reserve surviving heals before new ones and restore canvas paint state. The four native slots remain the cap. Production validation pending.

### Native attached-effect world placement

The original cache NPC scales are 83/128 for Ocellus and 96/128 for a Rift. The existing renderer compensates effect geometry for its parent scale, but the local offset and height were still multiplied by the NPC's scale. Divide local placement by inherited scale after the native world-to-local yaw rotation. Zero-offset transition graphics remain unchanged. Targeted tests cover twelve scale/rotation combinations; browser proof exercises the same method with an independent graphic and the live boss scale. No combat rules or camera changes.

### Results screen and camera evidence

The completed-attempt panel now has separate header, scrollable statistics and fixed reset footer, retaining the existing dark/gold design and all metrics. The browser checks actual completed-result geometry and records a screenshot. Local-only viewport diagnostics report the existing native player target, smoothed camera pivot, yaw, pitch, distance and canvas dimensions. The normal-input dodge fixture retains a screenshot and measured camera state; this is not a camera-behaviour change or a matched real-game perspective test.

### Exact native animation cycle boundaries

The original SDK wraps elapsed seconds using floating-point modulo. At a mathematically exact 32-cycle repeat the remainder can be almost one complete loop rather than zero. Sample in native 50 Hz cycles and snap only numerical residue within 1e-9 cycles. Preserve fractional-cycle interpolation and clamp non-looping animations to their final frame. Applied only to the temporary Ocellus SDK, not Sol or the camera. Regression tests use the actual pinned source function and 10,000 loop boundaries.

### Native rock seam

Clip original rock triangles just below the -1/128 cache floor plane, at -0.00783, instead of -0.015. The recessed backing reaches the same plane, with a 0.0000175-tile clearance. Coplanar floor faces remain excluded. No collision, material palette or camera change. Native source triangle count and rendered seam require production validation.

### Native sound/pose synchronisation

Native animation sound boundaries now use integral client cycles, matching the corrected pose sampler. The existing one-loop backlog cap, native variants, missing-cache sound guard and audio controls remain unchanged. Regression covers 10,000 native 32-cycle repeats, exact frame boundaries, cold starts, rewind and suspended-tab catch-up. Ocellus-only SDK patch; no camera or combat changes.

### Posed native HUD origin

Cache actor overheads and hitsplats use the actual rendered model root plus its scaled logical height. The old tile origin was 0.49 tiles above the actor root and could displace HP bars, curses and damage indicators. Sprite/fallback projection is unchanged, as are picking and the player-follow camera. This is a geometric alignment correction, not a claim of measured RuneLite pixel parity.

### Native Ocellus opaque/translucent presentation

The actual deployed NPC 16677 has 4,645 opaque and 146 translucent triangles (13,935/438 vertices), three contiguous runs, no textured faces or animated alpha. Separate solid and translucent materials on the same native geometry, preserve its index runs, and keep the solid faces in the opaque depth-writing queue. The translucent pass tests depth without writing it. Other actors, dynamic alpha and textured models retain the prior path. This is a renderer correctness decision, not a direct match of the game's software blending. Browser proof enforces original counts.

The untextured player uses a conservative material partition based on every active type-5 group in the shared native sequences. Guaranteed-opaque armour writes depth in the opaque queue; static or potentially animated alpha faces retain the existing transparent material and depth-writing behavior. All ten original equipment payloads are audited for exact opaque/potential-alpha coverage, including the 1,140/2,364/435 alpha-capable vertices of the bow/scythe/blowpipe. Textured loadouts remain on the old path. Local browser navigation was blocked by the environment; weapon-switch rendering and the new live material proof await production validation.

### Equipment switch rendering and recovery

Retain the logical height of a still-visible old player mesh during its replacement, avoiding a transient HUD projection jump. Failed cold draw loads may retry after one second; stale generations cannot invalidate a newer request. A local-only Chromium check runs the original SDK inventory actions after all encounter assertions, cycling scythe, blowpipe and back to the bow. It checks the actual selected asset, active pose mapping, geometry generation, vertex counts and opaque/alpha triangle coverage, and captures each switch. Verified prior production artifacts: boss 4,645/146 opaque/alpha triangles; default player 2,984/416. New switch test is not yet production verified.

### Cold native instance presentation

The warm-pool path already evicts failed shared pools. Cold actor draws now coalesce into one allocation request and keep only the newest presentation, rather than accumulating a callback per render. A failed allocation retries after a one-second cooldown; destroy or a synchronous warm frame discards the pending callback. The existing per-cue age, native animation frame, geometry and camera remain unchanged. Regression covers 100 requests, failed allocation, teardown and warm takeover. Performance gain is not yet benchmarked.

### Full-resolution top-down native surface

The optional 2D view now uses a distinct 896×832 native upper-surface bake (64 pixels/tile rather than the 16px minimap artwork). It preserves higher original rock lips and partial curb cells; missing playable pixels use the verified flat floor only, while collapsed pixels stay transparent. Floods paint only their active footprint and markers remain above them. All four immutable artwork readers retry failed requests after a cooldown without a per-frame request storm. This does not alter the 3D floor, camera or mechanics. New upper surface and runtime checks await full production verification.

### Viewport controls and resize

Ignore camera keydown events originating from editable/control/dialog elements or browser shortcuts. Blur, tab hide and touch cancellation clear held camera state. Reject invalid viewport dimensions, round legitimate fractional dimensions and reset the failure-log latch after a successful render/context restoration. Player-follow, default zoom/pitch and ordinary game keyboard controls are unchanged. Chromium now verifies CSS-pixel HUD/WebGL alignment after resize at DPR 1 and 2 and retains screenshots. New browser check pending.

### Void rim colour correction

A d6e4224 capture at tick 17 has the documented void background #1e2529, but the additive purple rim produces clipped pixels at #ff9eff and #fa84ff near the lower edge. The reference documents #9f48bd as the median rim colour (not the exact blending algorithm). Retain the joined native topology, width 0.18 and vertical height 0.15, but use constant #9f48bd RGB and a vertex-opacity gradient with normal blending. The same colour already drives the 2D gradient. This prevents additive saturation and is a rendering approximation, not verified client blending. Runtime proof checks both rim meshes, RGB, alpha endpoints and material flags.

### Attached effect alpha classification

The deployed cache payloads were decoded for seven attached graphics. Separate only guaranteed-opaque triangles, considering base alpha, active raw type-5 transforms and verified opaque texture 215. Preserve original ordered index ranges and all UVs. Other effects retain the previous path; potential-alpha materials retain existing depth behavior. The transition gains material runs (33 texture runs become 80 for ranged, 126 for melee/magic); this may increase draw calls and is not yet benchmarked. Compile audits assert exact counts for all seven effects; Chromium checks the actual transition material counts and unchanged native texture runs. The change is a conservative renderer correction, not verified OSRS priority sorting.

### Continuous camera input

Clamp wheel and pinch changes to the existing 2–20 orbit range instead of discarding overshooting steps. Normalise non-pixel wheel units, let browser modifier zoom pass through, use touch identity and Euclidean pinch distance, and rebase the remaining touch after one finger lifts. Cancelled touches clear state. Starting pitch, zoom, native player-follow and keyboard controls remain unchanged. New local Chromium proof exercises both limits, reverse step, browser shortcut and unchanged focus/yaw/pitch after the fight tests. Gesture fixtures passed; production pending.


### Native artwork fallback and HUD legibility

Preserve the decoded 224x208 native minimap underneath the top-down floor until the actual 896x832 stone art is ready. The 896x832 upper surface remains authoritative when available. During minimap decoding, reuse the upper surface if available and keep player/NPC dots visible even without terrain artwork; ignore nonfinite NPC coordinates. The void texture intentionally repeats once per tile in both renderers, so no UV change was made.

The three native prayer icons are verified 25x25 rasters. Reject mismatched dimensions. Prevent a partially charged Rift or damaged boss from presenting a completely filled multi-pixel bar; this is a trainer legibility choice, not verified client-exact raster rounding. Targeted canvas fixtures passed, including 25 inner-void tiles, 84 high-resolution stone tiles, and near-full/full/low-HP bars. New Jest cases committed; full build and live visual verification pending. No encounter or camera change. No visual score increase without rendered evidence.


### Independent attached graphics and complete native death presentation

Validated the current actor patch chain against the actual pinned SDK CacheRenderModel.ts at 9995966c094c4cd18ab8b05038c9890ab95a189f, not only the synthetic anchors. Attached mesh ownership is now asset plus replacement channel; two instances of the same native graphic retain independent placement and sequence-sound players. Replacement resets only that channel's sound cursor and removal retires only the matching mesh. Client-cycle spot timelines continue while an asynchronous equipment rebuild holds the previous actor pose, including fractional render-time visibility boundaries.

The actual pinned SDK Unit.detectDeath() starts the 15-tick countdown before the killing tick's postTick; the previous independent victory countdown consumed that tick and opened the result screen after only 14 elapsed intervals. Cache sequence 14872 has 440 client cycles (reference: ArchiveOcellusTrainer OcellusTimings.ts, commit 1727143bb794cfed370b5cb0a29022790320d3f7). Victory now includes the killing tick's postTick plus all 15 elapsed ticks and aligns with normal NPC removal. Browser smoke probes record start/end world and client ticks, sample early/middle/late death poses, and exercise two same-ID native 4314 graphics at independent world heights on the real equipped player.

Seven actor presentation fixtures, death countdown arithmetic and both new smoke diagnostic hooks passed in a JS harness. The actual pinned camera/viewport, instancer, animation, sound, minimap and bossbar source transformations also applied successfully. These are source and fixture checks, not a TypeScript build or completed Chromium run. Live revision endpoint remains inaccessible from this environment; production appearance, frame timing and deployment are unverified. No camera changes or combat mechanic alterations; visual progress scores held until rendered evidence.

## 26 November — personal explosion timing audit
- Compared Phase4Rules against the October 23 L6 RuneLite fight log and ArchiveOcellusTrainer timing evidence. Align on rise sequence 14863 (trainer tick 8; L6 P4 +4). Native 4339 marks occur at rise+9,+11,+13,+15,+17,+19 and +40,+42,+44,+46,+48,+50. Landing 14865 at +21; transition cast 14844 at +24/+52. The schedule is already correct; leave ticks, native sounds and effect durations unchanged. The reference explosion behaviour captures the player's tile at tick START on both mark and impact, while our SDK world patch deliberately moves the player before the NPC turn. Previously both explosion checks used the post-movement destination, allowing a reactive click on the visible mark to evade damage a tick too late. Capture the original tile in the Ocellus movement scope once per tick; use that for explosion mark, impact and one-tile haste only. Other hazard positions, prayer publication, movement and queue order unchanged. Browser fixture now proves a click during tick 16 moves on 17 and dodges 18, whereas a click during mark tick 19 moves on impact tick 20 but still takes the 14–16 hit. Added simulation tests across both cycles and movement snapshot test. Team logs establish the cadence; precise solo movement cutoff is supported by reference trainer documentation, not a direct solo packet capture. No changes to scenery or Sol.

- Extended the same tick-start snapshot to damaging void floor and lingering holes, matching the reference floor rule; a player leaving a damaging tile on that tick still takes its hit, while arriving on the tile takes the first hit next tick. Hole damage itself remains an unverified assumption. Also distinguish standing on a fragment when it matures (immediate heal) from arriving on its glow tick (heal next tick). Regular orb pickup and near-square entry retain post-movement coordinates. Source: reference void-floor, floor-holes and lifeforce-orb feature documentation, with recorded-fight support for standing-fragment recovery; no timing offsets changed. Added unit coverage for both sides of floor boundaries and the maturity-tick pickup edge case.

## 26 November — explosion visual timing (separate from movement cutoff)
- Inspected deployed Pages artifact 15103770810, spotanim 4339/sequence 14933: 21 native frames, lengths [4,3,3,3,3,2,2,2,2,2,2,2,2,2,3,3,3,3,3,3,3], exactly 55 client cycles. Posed geometry expands sharply at frame 12, client cycle 30 (600 ms after mark), consistent with the impact boundary. L6 has mark graphics at rise+9/11/13/15/17/19 and +40/42/44/46/48/50. Found a separate non-native additive floor plane that appeared at full .35 opacity the instant the mark was published and jumped to .48 at impact, contrary to the reference's shards first, late glow, then burst. Removed this extra 3D plane; the native sequence supplies its own glow. No attack schedule or collision changes. Cache audit pins each frame length and browser diagnostics record the actual instanced SDK currentFrame and its authoritative elapsed age; smoke rejects a missing warning or impact or incorrect frame age. Local Chromium navigation was blocked, so browser proof remains pending. This is an identified presentation mismatch, not proof that all perceived timing differences are resolved.

## 29 November — full Phase 4 timing audit
- Prior explosion correction 4d057c0: Test 45801033784 and production 45801033735 completed successfully. Compared L2 and L6 fight logs using rise 14863 as S+0 (trainer tick 8); both record hover 14864 at S+2, no new cast animation at inner lifeforce tell S+3, outer 14855 at S+34, cast-end 14856 at S+50, transition 14844 at S+24/+52 and landing 14865 at S+21. Remove erroneous inner cast, add missing outer cast-end from native cache, audit its documented 30-cycle duration and actual frame count during extraction (not yet independently measured). Retain existing hover loop, other schedules and geometry. Fix delayed fragment departure: when entering a mature orb, preserve it through the claim tick; start 4312 on the actual HP return tick, as described in the reference lifeforce-orb feature. Immediate maturity pickup and expiry still depart immediately. Added repeat-cycle and return boundary tests, updated real browser animation-action assertions. Other phase offsets, warning sounds, damage cadence, rift charge, Soul Split delay and overhead changes match the available reference. Solo parity and terminal outer cast hold behaviour are not directly established by the logs; no speculative changes to those. Pending CI/browser validation.

## 29 November — consistent timing across views and full-series proof
- c0d004f fast regression passed. Kept the actual recovered orb visible in the 2D tile indicators until its scheduled HP-return tick, matching the native 3D departure; both use the same predicate, including immediate maturity pickup and expiry. The rift timer previously vanished on detonation, before it could show full charge. Track the actual detonation tick and show a full bar on that tick only; killed rifts still hide the bar immediately. Extend the existing browser explosion frame trace to all twelve first-cycle pulses in the normal encounter, checking native frame age and both warning/impact coverage. These changes do not alter damage, player movement, geometry or scheduled mechanics. The mature orb's 32-cycle native loop is retained: the repeated 4310 packets in L6 establish visibility, but do not alone prove how the original client restarts or composites the sequence. Production verification pending.

## 29 November — Phase 1 timing completion pass
- b67168b production and regression both passed; the browser logs confirm all twelve native explosion mark/impact pairs, both landing sequences, native rift charge/detonation and actual scenery raster contribution. Reopened October 23 L1/L2/L6 fight logs at reference revision 1727143bb794cfed370b5cb0a29022790320d3f7; normalize each fight to rise 14863. L6 reports inner/outer orb floor packets one tick before lifeforce drain, each with 30-client-cycle delay, confirming current native visual onset. Added independent replay fixtures for five observed boss cycles, four explosion cycles, warning graphics, fragment creation/maturation/expiry. Reviewed OSRS Wiki strategy description; consistent six personal explosions two ticks apart, next-tick impact. Fixed concrete SDK timing risk: server area cues previously used a wall-clock setTimeout for fractional delays, so pauses, reset, and tick speed changes could cause stale or early sounds. Queue native offsets on the encounter clock and flush before every unpaused draw plus exact tick publication; preserve original emission tile, discard past-tick cues, reset on encounter finish/death. Unit tests simulate 30/60/120/144 FPS at 300/600/1200ms per tick and dropped frames, pause/reset. Production smoke checks all direct server cue dispatches and delayed cue timing, in addition to existing actual WebAudio checks. This does not establish solo parity, exact real-game sound starts, real-device frame pacing or unverified lingering-hole behaviour. Keep scenery unchanged. CI pending.

## 29 November — Phase 1 production proof and actor playback-rate correction
- Revision 236ea4f passed both Node suites and production deploy 46289981961. Actual browser trace confirmed 16 direct server cues and five delayed ranged/magic cues; measured dispatch lag ranged from about 23 to 60ms at 600ms game ticks. The measured run did not include a melee fractional cue. Reviewed the November 11 update (Phase 2 shortening and solo/duo HP scaling, not evidence of a Phase 4 timing change) and available guide descriptions. Found a separate SDK clock mismatch: CacheRenderModel.clientTick advances exactly 1/50s per physical client tick regardless of Settings.tickMs, but Ocellus floor graphics already follow encounter time. Changing the entire SDK client clock would double-scale movement, whose base speed already uses Settings.tickMs. Instead apply an isolated actor-loop rate accumulator with exactly 30 native cycles per game tick, leaving the 20ms input, movement and camera clocks alone. Preserve normal 600ms callback and interpolation behaviour, reset accumulator on viewport reset. At faster speeds sub-client interpolation is capped to one native cycle; exact wall-time frame pacing remains a browser/device verification task. Added unit tests for nine rates, including fractional 450/900ms periods. Corrected the recorded timing fixture wording: L6 directly records 30 explosion marks through S+139; later repeated offsets in the four-cycle regression are predictions, not additional recorded marks. No change to encounter offsets, scenery, Sol or damage. Solo comparison and lingering-hole damage remain unresolved; previous verified deployment is preserved while new build tests run.

## 29 November — Phase 1 real browser speed and melee coverage
- Revision dd084b8 passed regression on both Node versions and production build/deploy 46290774021. Browser logs confirmed all 12 explosion pulses, 16 direct server sound cues, five fractional ranged/magic cues and complete scene regression checks. Added separate loopback-only native browser timing fixtures with seed 0 (melee first) at 400ms and 900ms game ticks. Both drive the real encounter, replenish only HP, pause around the first explosion, check that the physical/native actor clock counters and queued sounds do not move while paused, resume and require actual native warning/impact frames. Record the actual synchronous WebAudio source start for melee tell 12572 at tick 32+0.1 and impact 12567 at 37+0.1, not merely presence of a scheduled cue. Validate the actor accumulator against observed real client callbacks. Native timing evidence will be saved as a browser artifact. Production check pending; no change to public encounter mechanics or visuals. Remaining game evidence gaps are exact solo capture and permanent-hole damage, which the reference explicitly labels as an assumption.

## 29 November — first-use server audio readiness
- 2d639d2 regression succeeded but production 46292646611 stopped on the new melee audio assertion (400ms tick fixture, cue 12572 at tick 32.12525): actual synchronous source starts 0, decoded buffer null, AudioContext running. The normal-speed trace exposed the same first-use issue for ranged 12555/12556 and magic 12554; later ranged repeats started immediately from cached buffers. This is a real timing bug hidden by the old dispatch-only assertions, not a reason to widen the timing tolerance. Await synthesis of all nine direct server cues in the real region startup preload; native animation sounds continue through the SDK's existing warmup. Verify the cue catalogue against multiple seeds, test startup waits for a deliberately slow buffer, reject missing/empty buffers, and allow silent browsers without WebAudio. Tighten the normal-speed browser test to require actual synchronous WebAudio starts, decoded buffers and running context for all direct and delayed cues; retain both variable-speed melee fixtures unchanged. Previous dd084b8 deployment remains live until the new checks pass. No change to encounter mechanics or scenery. Pending production proof.

## 29 November — successful first-use audio deployment and timing boundary closure
- 768fd6a passed both Node suites and production run 46294794282, including deploy. Actual normal-speed first-use ranged/magic buffers started once. Real 400ms and 900ms fixture runs verified melee tell and impact, native clock rates (843 native/562 physical and 842/1263), frozen pause state, and both explosion poses. Frame-limited dispatch can still lag its target within the same game tick (up to roughly 160ms in software-rendered fixtures); exact device-level audio latency is not established. Added exhaustive boundary regressions for all three prayer styles at both transition hits across three cycles, all 84 floor tiles at every offset, all 36 personal explosion pulses and last-legal-tick fragment pickup versus expiry. These assert current evidenced rules, not direct solo verification. No gameplay or geometry changes. Remaining external evidence: solo movement/prayer deadlines and actual permanent-hole damage. Keep the assumption unchanged until footage or logged hits support a correction.

## 29 November — Phase 2 initial weapon audit
- Phase 1 boundary suite d260c94 passed both Node jobs. The verified 768fd6a production baseline remains the known-good runtime. Inspected pinned SDK 9995966c weapon classes, roll/landing pipeline and region rift model. Corrected accurate-style attack speed: Twisted Bow 6/5/6 ticks and Blowpipe 3/2/3 ticks (accurate/rapid/longrange); original code treated accurate as rapid. Sources: https://oldschool.runescape.wiki/w/Attack_speed and https://oldschool.runescape.wiki/w/Toxic_blowpipe. Twisted Bow's outside-CoX 250 magic cap is consistent with the published ranged rebalance; retained formula pending exact integer rounding audit. Fixed Scythe phantom hits against one-tile rifts: single primary gets one hit plus distinct targetable mobs on the existing arc; size 2 gets two and size >=3 gets three hits on primary, at independent 100/50/25% max-hit multipliers, preserving base multiplier. Rifts and Ocellus do not consume movement space, so cleave checks combat eligibility and tile intersection rather than the movement-collision gate. Sources: https://oldschool.runescape.wiki/w/Scythe_of_Vitur and https://oldschool.runescape.wiki/w/Size. Patched only the Ocellus temporary SDK, not Sol. Six executable fixture checks passed during preparation; anchors applied successfully to all three exact pinned SDK sources. Full SDK compilation and live combat verification remain pending. Blowpipe spec healing uses raw roll at launch in SDK; published behaviour can heal based on uncapped/pre-reduction damage, so do not change Ocellus-specific healing without more evidence. Ranged defence subtype values, damage roll rounding, exact deflect reflection and explosion haste/reduction still need audit. No Phase 1 timing rules or scenery changed.

## 29 November — Phase 2 base combat math
- Prior weapon correction 0cbbb6e completed both Node regression jobs and production deploy 46296169876. Audited SDK Weapon and RangedWeapon against OSRS Wiki DPS formulas and weirdgloop/osrs-dps-calc integer scaling. Corrected the inclusive attack/defence probability denominators (2*(roll+1), rather than 2*roll+1) and strict random comparison, preserving guaranteed hit. Implemented the 29 May 2024 combat rebalance minimum-one rule for successful player-to-NPC base damage rolls with positive maxima. Failed accuracy, true zero maxima, guaranteed-max rift rolls, NPC rolls and later reductions remain distinct. Reworked Twisted Bow passive to use integer intermediate percent rounding and integer multiplication, capped at 250 magic outside CoX. At capped magic this is 140% accuracy and 215% damage (not 250%). Preserve other ranged weapon multipliers and current base max-hit calculation. Six executable checks passed in preparation, including exhaustive small attack/defence rolls, positive max range, reference scaling vectors and actual patched base roll code. All three patch anchors validated against the pinned SDK. Only the Ocellus temporary build is changed; full regression/build and actual gameplay verification pending. Source: https://oldschool.runescape.wiki/w/Update:Project_Rebalance:_Combat_Changes and https://github.com/weirdgloop/osrs-dps-calc/blob/main/src/lib/PlayerVsNPCCalc.ts. Exact Ocellus reflection, haste, individual ranged defence subtype stats, food and spec healing remain outstanding. No scenery or established encounter timing changes.

## 29 November — Phase 2 projectile flight clock
- 5b373bf passed both Node regression suites; production run 46297641885 was still active when this change was prepared. Audited the pinned SDK ProjectileGraphic and World.clientTick. Region-owned projectile graphics still used one physical client cycle per callback and computed duration from Settings.tickMs/20, whereas native launch and hit-early offsets were fixed 20ms cycles. At 400ms a three-tick Twisted Bow projectile with start 30/hit-early 30 had end 30, no visible flight. Use 30 native cycles per game tick for all offset conversions, advance the independent projectile visual clock by 600/Settings.tickMs, and snap only near-exact integers. Normal 600ms speed and combat queue delays unchanged. Eleven executable fixture checks pass across seven rates, explicit/legacy offsets, mid-flight speed change, sound once and exact normal-speed preservation. Applied anchors to the exact pinned Projectile.ts. Browser projectile playback at varied speeds still needs direct proof. Toxic Siphon reference confirms 2x accuracy, 1.5x damage and 50% healing from uncapped roll even on overkill; do not change the spec's encounter-specific reduction interaction or launch/landing heal timing without direct evidence. Source: https://oldschool.runescape.wiki/w/Toxic_blowpipe. No new damage assumptions, no Sol changes.

## 29 November — Phase 2 sequential landing damage audit
- Audited SDK Unit.processIncomingAttacks. It limits HP only after the entire queue; multi-hit or overlapping projectiles can report more applied damage than remaining HP, and subsequent beforeHit callbacks can see negative HP. For positive player-to-NPC landings only, cap each hit after existing beforeHit modifiers and cancel-on-death handling, immediately before hitsplats and post-hit callbacks. Preserve raw launch rolls, scripted player recovery, NPC attacks and damage timing. Five executable queue fixture tests pass (including 19 HP receiving 15/10/5 -> 15/4/0; reduced hits, healing, canceled attacks and nonplayer scope). Patched exact pinned Unit source. This does not fix the separate pre-launch HP cap before explosion reduction or XP accounting; those require a deeper weapon pipeline audit. Reopened ArchiveOcellusTrainer timing recipes at 1727143b: 60% reduction is an inferred generalization of a five-tick weapon claim (50% also cited), flat three-tick haste is community-tested/unconfirmed, reflection 10% is explicitly owner-estimated, and rift max rolls for standard melee/range plus attack reset are supported by reference. Leave those uncertain assumptions unchanged. Both this and the prepared projectile clock correction require production integration. Sol and scenery unchanged.

## 29 November — Phase 2 low-HP launch and Toxic Siphon audit
- Prior revision 421e87c passed unified build and Pages deployment 46300384542. Pinned Weapon.rollDamage, attack sanitisation and Projectile constructor independently capped damage against target HP before the existing landing-time Ocellus reduction. Opt only OcellusBoss into retaining ordinary player weapon rolls through those three caps, preserve the weapon hard cap, protection checks, launch XP amount and special attack callbacks. The existing sequential landing cap runs after the boss's Deflect and explosion callbacks. Example: 50 raw against 15 HP during 60% reduction now lands 15, not 6. Twelve executable fixture checks passed, including HP changes during flight, scope, blocked attacks, special attacks and hard cap; both pinned source anchors validated. XP is still calculated at launch and can differ from landed damage; precise XP/Deflect behaviour and special attack cap ordering are not established. The pinned Blowpipe spec unconditionally clamped the player's health to base HP, which could erase recovered lifeforce even on a miss. Use the existing restoreHitpoints method only for a successful attack with positive raw-roll healing; preserve launch timing and raw-roll heal amount. Eight executable fixture checks passed, including above-base HP, misses, failed attack and ordinary heal cap. Both fixtures now run in the existing Node regression suite and again during the Ocellus production build. Ocellus-only changes; no scenery, camera, encounter schedule, Sol or unverified damage coefficient changes. Full SDK compile/browser confirmation pending.

## 30 November — Phase 2 Toxic Siphon and detonated Rift queue
- Prior 5d96620 passed unified build and Pages deployment 46301263158. The pinned Blowpipe special heals from damageRoll rather than capped damage. Add a local copied-bonuses marker to opt Toxic Siphon into the boss-only deferred HP cap; other stat-draining specials retain the existing cap. Expanded the existing 12-group executable launch fixture with five special cases and a separate marker-isolation check; verified all three pinned anchors. No change to raw-roll heal timing, launch XP, reflection or the assumed explosion reduction coefficient. Detonated rifts previously retained pending incoming projectiles during the two-tick native despawn, permitting late hit callbacks against an already logically removed target. Keep landed splats and retire only pending combat hits on markDetonation; leave independent flight graphics and the charge animation intact. Five executable queue cleanup scenarios passed and a Jest regression exercises the actual Rift method and charge frame. This does not settle the exact kill-vs-detonation priority on the charge boundary; no speculative timing changes. No scenery, camera or Sol changes. Full compilation and browser verification of the new revisions pending.

## 30 November — Rift lethal-hit reconciliation and visible hitsplat slots
- The pinned SDK prepends new mobs, resolves all NPC incoming queues, then runs death detection in attackStep. Existing Rift queues can therefore reduce HP to zero before the older boss calls the encounter simulation, while the Rift remains logically alive until death detection. Reconcile already-resolved zero-HP Rifts before sim.step; reserve the logical removal and consume its reward exactly once at the normal SDK death callback. Preserve SDK death countdown/pose and existing chat timing; retire pending hits on actual kill as well as detonation. Reject targeting zero-HP Rifts. Six executable state fixtures passed; three new Jest cases cover real reconciliation, detonation exclusion and fallback death. Real-game same-tick tie-break is not established; this is the deterministic trainer ordering of already-resolved hits, not a claim of solo parity. Also fix the native four-slot hitsplat allocator: filter suppressed hits before slicing, rather than allowing invisible hits to exhaust the visible budget. Use the same selection for boss healing slot occupancy. All five HUD fixtures passed and the exact pinned Unit anchor applied. No damage coefficient, scenery, camera or Sol changes. GitHub has not reported checks for eb68846 or these new changes; last confirmed deployed revision remains 5d96620.

## 30 November — canceled-hit and terminal boss combat queues
- In pinned Unit.processIncomingAttacks, cancelOnDeath was evaluated after beforeHit, allowing canceled attacks to execute impact callbacks and remain in incomingProjectiles as apparent landed hits. Move the existing cancellation predicate before the callback and remove canceled entries after queue iteration. Preserve delayed, already-landed, non-cancelable and valid hits; leave independent flight graphics alone. Nine executable fixture assertions passed and the exact pinned source anchor applied. The fixture is wired into both the existing Node regression and the Ocellus build. Also retire pending boss combat projectiles on death, reject new projectiles after zero HP/death, and reject zero-HP boss targeting. Preserve killing splats and the existing death pose/countdown. Five executable cleanup scenarios passed and a Jest case covers terminal targetability and queue behavior. No changes to same-tick multi-hit damage, XP launch semantics, reflection, arena, camera, or Sol. These revisions are committed but await full compilation/browser proof; latest confirmed unified deployment is 5d96620 unless subsequent checks report success.

## 30 November — combat style and special energy audit
- The pinned RangedWeapon effective accuracy and damage formulas read bonuses.isAccurate but the base attack never populates it from the selected style. Copy player attack bonuses and set the flag from AttackStyle.ACCURATE for ordinary and special attacks, preserving all other flags and options, including Toxic Siphon. The pinned Scythe always defaults to slash and never sets Reap's +3 Attack; apply the selected slash/crush type and Reap accuracy on the player branch before all Scythe hits. Strength style already comes from the SDK controller. Sources: https://oldschool.runescape.wiki/w/Ranged and https://oldschool.runescape.wiki/w/Scythe_of_Vitur. Also fix Player.attack: an underfunded selected special previously fell out of the branch returning true without a hit, causing phantom attack timing. Clear the toggle and fall through to the existing ordinary attack; funded special success/failure and energy accounting remain unchanged. Source: https://oldschool.runescape.wiki/w/Special_attacks (insufficient energy fallback update). All nine weapon fixture tests executed successfully, including six energy-boundary cases, style isolation, special flag preservation, previous speed and cleave tests; exact pinned RangedWeapon, Scythe and Player anchors validated. The Ocellus Wiki's available stats excerpt concerns earlier NPC IDs, not 16677; no ranged subtype defence values inferred for Phase 4. Defensive style, exact XP semantics and other special attack effects remain to audit. No scenery, camera, Sol or encounter schedule changes. Recent commits still lack reported build statuses; last confirmed deployment 5d96620.

## 30 November — defender style and heal-splat lifetime
- The pinned melee defence calculation incorrectly read the attacker's current Defence and attack style bonus. Correct it to the defender's current Defence and defender style; ranged player defence now uses integer rounding, +8 and the same defender style. Defensive/longrange +3, controlled/STAB +1 (the SDK's STAB is controlled), otherwise zero. NPC rolls and scripted Phase 4 damage remain unchanged. Sources: https://oldschool.runescape.wiki/w/Damage_per_second/Melee and https://oldschool.runescape.wiki/w/Ranged. All nine combat-math fixture tests passed, and the exact pinned Weapon, MeleeWeapon and RangedWeapon anchors were verified. Magic defence needs separate evidence for prayer/rounding, so not changed. Boss healing indicators used the encounter clock, which freezes at death; switch both creation and expiry to the world tick with an encounter fallback. Three executable lifetime checks passed; Jest regression added. No geometry, camera, Sol or timing changes. Workflow 46367661917 for 6a04d79 was in progress at the asset build; latest commits require full compilation/browser verification.

## 30 November — Magic defence and offensive prayer math
- Revision 6a04d79 passed unified build and Pages deployment 46367661917. Correct player magic defence to independently truncated 70% effective Magic + 30% effective Defence, then stance +8 and equipment. Use separate integer prayer factors from actual active prayers; Mystic prayers boost Magic defence only, ordinary skin/Piety/Rigour boost Defence only, Augury boosts both. This also corrects ordinary melee/ranged player prayer defence while preserving NPC formula branches. Reference: https://github.com/weirdgloop/osrs-dps-calc/blob/main/src/lib/NPCVsPlayerCalc.ts and src/enums/Prayer.ts. Correct Augury offensive Magic accuracy from 20% to 25%, apply Mystic Lore/Might/Augury damage bonuses (1/2/4%) additively after equipment multiplier in base MagicWeapon player max hit, and cap Shadow equipment multiplier at 2.0. Use integer permille for equipment-plus-prayer max hit boundaries. Sources: https://oldschool.runescape.wiki/w/Augury and https://oldschool.runescape.wiki/w/Maximum_magic_hit. Existing spell subclasses overriding max-hit behaviour require separate audit; no change to powered staff base level or scripted NPC damage. Thirteen combat-math fixture tests executed successfully; pinned anchors verified for Weapon, MeleeWeapon, RangedWeapon, MagicWeapon and TumekensShadow. No arena, camera, encounter schedule or Sol changes. New commits need full production verification.

## 30 November — attempt reset and XP overlay lifecycle
- The pinned Region.reset clears logical projectiles but not projectileGraphics, which can reintroduce old models into a newly reset viewport. Clear that queue and reset the existing XP controller's four empty slots, last skill and timeout before new actors initialise. Refresh the existing XP overlay inactivity timer when a real drop arrives; placeholder drops do not refresh it. Seven world-loop fixture tests executed successfully, including the two new reset/XP lifecycle tests; exact pinned Region and XpDropController anchors validated. No XP amount or launch/landing semantics changed. Audited PoweredStaff accuracy: the existing +2 accurate/+9 base is algebraically equivalent to +3 accurate or +1 longrange with +8 base, as also implemented by the Wiki calculator's PlayerVsNPCCalc.ts. Retain current powered-staff base max hit and XP rates pending direct evidence for longrange XP and Ocellus deflection. No change to encounter timing, arena geometry, camera or Sol. Latest confirmed deployment 8e5e60e; 71b725f and subsequent revisions require full build/browser proof.
