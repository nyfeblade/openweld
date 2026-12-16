# Offline components

OpenWeld uses Open CASCADE Technology via Replicad, replicad-opencascadejs and occt-import-js for CAD, @tarikjabiri/dxf for drawings, the CMU Pronouncing Dictionary via cmu-pronouncing-dictionary for English phonemes and LAME via @breezystack/lamejs for MP3. These packages are included in the local build. The accompanying notices cover their separate licenses.

- https://replicad.xyz/ and https://github.com/sgenoud/replicad
- https://dev.opencascade.org/ and https://github.com/kovacsv/occt-import-js
- https://github.com/dxfjs/writer
- https://github.com/cmusphinx/cmudict
- https://lame.sourceforge.io/ and https://github.com/shijinyu/lamejs

The upstream libraries are unmodified. The source tree includes the build scripts and package-lock.json with the exact library versions, tarballs and integrity checks. To relink, run npm ci, replace the relevant library in node_modules with your compatible build, then run npm run build. The CAD kernels are loaded only on demand.
