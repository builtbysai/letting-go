# The Art of Letting Go

A 46-second real-time 3D artwork for two eagles above a sea of rose, apricot and violet clouds. A wide opening gives each bird its own path. The camera closes as their talons meet and follows part of their loss of altitude. Their recovery arcs return the horizon to the frame.

Serve this directory with a static HTTP server and open index.html in a WebGL-capable browser. The local Three.js module is the sole library. Click or press Space to pause and resume. R restarts. The optional query parameter `?at=26` opens a paused frame at that time in seconds. Reduced-motion preferences start the piece paused.

- **js/eagles.js** builds the bodies from elliptical cross sections, the beaks from tapered hooked profiles, and individual cambered feather vanes from surface grids. Rigid geometry sharing a wing joint is batched together. Each bird has independent shoulders, wrists, tail fan, neck and legs.
- **js/main.js** contains timed three-dimensional flight paths, camera staging and animation. Heading follows the path tangent. Downstrokes are individually cued, with a delayed wrist response. During descent, both gripping feet share a world-space anchor while the bodies turn about an oblique axis.
- **js/atmosphere.js** builds the continuous lobed cloud surface, crest shadows, atmospheric scattering approximation, colored light sources and sky shader.

Flight references include [raptor wing morphing with flight speed](https://pmc.ncbi.nlm.nih.gov/articles/PMC8277465/) and [Cornell Lab’s bald eagle life history](https://www.allaboutbirds.org/guide/Bald_Eagle/lifehistory). The choreography interprets the display artistically.
