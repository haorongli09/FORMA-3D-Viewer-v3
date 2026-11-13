# FORMA public showcase

Site: https://a15876577124-alt.github.io/FORMA-3D-Viewer-v3/

GitHub Pages publishes only the `dist` artifact built by `.github/workflows/pages.yml` from `main`. The repository root is not the website root. Every successful deployment includes `SOURCE.json` with its source commit and `STATIC-MANIFEST.json` with shipped asset hashes.

The existing dependency-closure packer uses Node.js built-ins; the deployment does not install the local asset-processing dependencies or run an AI service.

## Available online

- Curatorial home, collection catalog and all five work details.
- Interactive Gallery with model selection, camera and viewing settings.
- Formal FORMA mark and Spatial Construction V2.
- Studio workflow introduction with genuine local-workspace screenshots.

The public Studio page is an introduction, not the local editing workspace. Asset import, processing, version saving/comparison, Technical Playground conversion and AI Agent operations require the full local application and its backend. Private libraries, generated versions, backend configuration and credentials are excluded from the website artifact.

## Local preview and full application

Run `node tools/static-release.mjs --pack=dist` in a source checkout, then `node serve.mjs` inside `dist`; use the address printed by the server. The packer refuses to overwrite an existing output directory. For another candidate, use a new directory under `test-out/`.

For the full local application, install locked dependencies with `npm ci` if necessary, then run `npm start` in the source checkout. Existing local assets and service configuration remain local.

## Updating and recovery

Pushing a reviewed commit to `main` triggers the Pages workflow. It may also be run manually. Verify the deployed `SOURCE.json`, navigation, five models and static Studio boundary after deployment.

The pre-deployment product baseline is `2f0b4ed308b3441a72e95c4c5c8ce10ffe9285d4` (`candidate/forma-2026-11-14`). The former remote baseline is `0b7c3d00ae47ac7fe385dbfa8dc8868f93d1e14a` (`recovery/main-before-2026-11-14`). Restore through a reviewed revert or a new release; do not force-push or overwrite private workspace data.

The repository and website are public. Displayed models and textures are delivered to the browser and can be downloaded; a showcase deployment does not provide copy protection. Third-party software notices are retained. Model authorship and detailed artwork permissions remain as recorded in the existing project materials; deployment does not create a new ownership claim.
