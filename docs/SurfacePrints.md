# Surface prints

Apply seams, painted markings, worn metal or deposits in rest coordinates. A print crosses multiple UV charts. OpenWeld transfers the result to the material's base color, tangent-space normal and packed occlusion, roughness and metalness channels. Any viewer that reads glTF metallic-roughness textures can display the marks offline.

## First pass

Choose a mesh with a dedicated layered surface, default texture transform and valid triangles. This example assumes a horizontal part spanning two metres in X and Z. Submit the operation via the ordinary edit batch, replacing Sheet with the actual node ID.

```json
{
  "op": "atlas",
  "id": "Sheet",
  "angle": 52,
  "gutter": 3,
  "weather": {
    "samples": 0,
    "edges": 0.42,
    "grime": 0.43,
    "prints": [{
      "plane": "xz",
      "box": [-1, -1, 1, 1],
      "side": 1,
      "resolution": 1024,
      "color": "#ffbd50",
      "marks": [
        ["groove", -0.8, 0.31, 0.8, 0.31, 0.024, 0.92],
        ["paint", -0.42, -0.34, 0.42, -0.34, 0.12, 0.93],
        ["alloy", -0.89, -0.81, -0.89, 0.81, 0.08, 0.84],
        ["stain", 0.69, -0.05, 0.71, 0.87, 0.09, 0.8, 0]
      ]
    }]
  }
}
```

A row contains the channel, start U, start V, end U, end V, width, opacity and optional end opacity. Use matching endpoints for a dot. Coordinates and width use mesh units before object transforms. Opacity ranges from 0 to 1. Each layer accepts a separate overall opacity and paint color. Existing material color factors still tint the final color.

| Plane | U | V | Side axis |
| --- | --- | --- | --- |
| xy | X | Y | Z |
| xz | X | Z | Y |
| yz | Y | Z | X |

The box contains minimum U, minimum V, maximum U and maximum V. Side 1 selects normals facing the positive side axis and −1 selects the opposite side. Default 0 reaches both. Projection fades on steep surfaces. The sheet projects through the object and can affect several disconnected surfaces within the same mesh.

## Check the result

The recipe lives at `node.geo.atlas.weather.prints`. Keep the source project for later edits. Reopen the UV atlas view for individual channels. The exported material extras report `atlas.marks` and `atlas.prints` for the input recipe. These counts include marks outside the visible surface. Inspect the actual textures and the mesh in a neutral viewer.

Resolution controls rasterization on the longest side of the projection, with a default of 1024. Choose a power of two between 128 and 2048. The final texture resolution comes from `surface.size`. Smaller LODs can lose subpixel details. The projection budget allows six sheets and 12,000 marks per receiver, up to eight megapixels of temporary projections and 48 million candidate stroke pixels. Split large diagonal strokes into smaller segments if needed.

Segmented flex now works with a baked atlas. The bake runs before flex refinement and each UV seam retains separate vertices when edges split. Morph targets and normals follow the refined geometry through export and reduction. Existing arbitrary morph caches are outside this workflow.

Run `node --test test/weather.test.mjs test/flex.test.mjs test/fabrication.test.mjs` for the projection, flex and UV checks. The Vesper example exercises five printed materials, including two flex assemblies.
