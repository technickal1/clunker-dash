# Clunker Dash in Unity: a side-by-side test

Meadow Hills, the first road, remade in Unity so it can be compared with the web game (Three.js/WebGL). It is an
experiment: the web game, the TV app and the website don't use anything here.

- **Same road, same rules.** `tools/export-meadow.mjs` runs the real `game.js`, `roads.js` and `cars.js` in Node and
  writes everything Unity needs into `Assets/Clunker/Resources/meadow.bytes`: every scenery piece, the Clunker at all
  11 build stages, the ramps, boosts, cones, puddles, glider parts, the launcher's spring and plate, the road's bends and
  hills, the things on it and the garage prices. The physics in `Scripts/Game.cs` is `game.js`'s `step()`, ported
  line by line at the same 60 steps a second, so a launch goes as far in both.
- **What's Unity's own:** the lighting (URP Lit with a real sun and soft shadows instead of baked colors), the sky,
  post-processing (tone mapping, bloom, color), dust and smoke particles, and the UI.
- Not ported: phones as controllers, split screen, the other roads, settings.

## Playing it
- On the web: `/unity/` on the game's site, once it's built and merged (`unity/web/` holds the build).
- In the Unity Editor: open this `unity/` folder with Unity 6.3 LTS, run **Clunker > Set up project** once, open
  `Assets/Clunker/Meadow.unity` and press Play. Space (or Enter) to pull back and let go, arrows to steer, Down folds the glider.

## Building
```
unity/tools/export-meadow.mjs                     # after the web game's road or cars change
Unity -batchmode -quit -projectPath unity -executeMethod Clunker.ClunkerBuild.BuildWeb      # -> unity/Builds/Web
Unity -batchmode -quit -projectPath unity -executeMethod Clunker.ClunkerBuild.BuildAndroid  # -> an APK for the TV
```
Copy `Builds/Web` to `unity/web/` to publish it (the Pages workflow puts it at `/unity/`).
