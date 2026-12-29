# Campfire prototype

This is a local visual prototype, not an online-avatar or presence feature.

- Boss uses the existing 54-joint rig. The mug follows the right-hand grip; the left hand is posed independently. The notification sequence puts the mug on the stump before the authored stand, hook and seated return. The scene uses no ground shadow.
- Pudge uses the user-supplied untextured Tripo mesh and image reference. Front vertex colors were projected from the provided image with a silhouette-aligned camera and landmark correction. Occluded and rear surfaces are approximate hand-painted colors, not recovered original textures.
- The model is reduced with normal-aware vertex clustering, assigned a manually placed 16-joint skeleton and loaded only by the campfire scene. Pudge's hook and cleaver remain attached to the hand rig. The seating and small breathing/head movements are procedural. The supplied source mesh is not overwritten.
- The second seat and avatar are separate from Boss and can later be driven by real company presence. Current occupants are decorative; no accounts or presence are inferred.
- Run npm run test:campfire for the local browser regression (desktop, mobile, reduced motion, actual notification hook, group detail and seated frames). Test with Edge installed on the development machine.
