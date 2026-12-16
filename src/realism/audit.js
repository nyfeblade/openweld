// Run on a re-imported GLB. The estimate assumes RGBA8 plus a complete mip
// chain. Aliased ORM slots count once per decoded image.
const keys = ['map', 'normalMap', 'aoMap', 'roughnessMap', 'metalnessMap', 'emissiveMap']
export function auditSurfaces(materials, doc, warnings) {
  const images = new Set(),
    surfaces = []
  let textureBytes = 0
  for (const material of materials) {
    const src = doc.materials?.[material.name]
    const channels = {}
    for (const k of keys) {
      const image = material[k]?.image
      if (!image?.width || !image?.height) {
        if ((src?.surface && k !== 'emissiveMap') || (src?.detailBake && src[k]))
          throw Error('GLB dropped ' + k + ' on ' + material.name)
        if (src?.[k]) warnings.push('Check exported ' + k + ' on ' + material.name + '.')
        continue
      }
      const { width, height } = image
      channels[k] = [width, height]
      if (images.has(image)) continue
      images.add(image)
      let w = width,
        h = height
      for (;;) {
        textureBytes += 4 * w * h
        if (w === 1 && h === 1) break
        w = Math.max(1, w >> 1)
        h = Math.max(1, h >> 1)
      }
    }
    if (
      src?.emissive &&
      src.glow > 0 &&
      material.emissive?.getHex() === 0 &&
      !/^#?000000$/i.test(src.emissive)
    )
      throw Error('Missing emissive color on ' + material.name)
    if (src?.clearcoat > 0 && !material.clearcoat) warnings.push('Check clearcoat on ' + material.name + '.')
    if (src?.opacity < 1 && !material.transparent) warnings.push('Check alpha on ' + material.name + '.')
    surfaces.push({
      name: material.name,
      ...(material.userData?.atlas ? { atlas: material.userData.atlas } : {}),
      channels,
      opacity: material.opacity,
      clearcoat: material.clearcoat || 0,
      transmission: material.transmission || 0,
    })
  }
  return { surfaces, rgba8MipBytes: textureBytes }
}
