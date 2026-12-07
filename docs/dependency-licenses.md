# Dependency license inventory

Generated from package-lock.json by `npm run review:licenses`. The Community Edition source uses the Apache License 2.0; this inventory does not change third-party license terms.

469 locked package entries (including optional packages for other platforms). Detailed metadata: [dependency-licenses.json](dependency-licenses.json). SPDX expressions are reported as declared, without treating AND as an alternative.

| Direct dependency | Locked version | Declared license | Use |
| --- | --- | --- | --- |
| @tailwindcss/postcss | 4.3.3 | MIT | Development |
| @types/bcryptjs | 2.4.6 | MIT | Development |
| @types/node | 20.19.43 | MIT | Development |
| @types/nodemailer | 8.0.1 | MIT | Development |
| @types/pg | 8.23.1 | MIT | Development |
| @types/react | 19.2.18 | MIT | Development |
| @types/react-dom | 19.2.5 | MIT | Development |
| bcryptjs | 3.0.3 | BSD-3-Clause | Runtime |
| eslint | 9.39.5 | MIT | Development |
| eslint-config-next | 16.4.6 | MIT | Development |
| ipaddr.js | 2.3.0 | MIT | Runtime |
| jose | 6.2.10 | MIT | Runtime |
| lucide-react | 1.34.0 | ISC | Runtime |
| next | 16.4.6 | MIT | Runtime |
| nodemailer | 10.6.1 | MIT-0 | Runtime |
| openai | 6.49.0 | Apache-2.0 | Runtime |
| pg | 8.23.0 | MIT | Runtime |
| react | 19.2.4 | MIT | Runtime |
| react-dom | 19.2.4 | MIT | Runtime |
| sonner | 2.0.8 | MIT | Runtime |
| tailwindcss | 4.3.3 | MIT | Development |
| typescript | 5.9.3 | Apache-2.0 | Development |
| zod | 4.6.7 | MIT | Runtime |

## Distribution review

- Most dependencies use permissive licenses. Preserve their copyright/license notices when redistributing source, browser bundles, or images. Nodemailer uses MIT-0.
- Next.js depends on sharp (Apache-2.0) and prebuilt libvips packages (LGPL-3.0-or-later). Some sharp platform packages declare combined Apache/LGPL/MIT obligations. The lockfile inventory is not a full inventory of native binary subcomponents. Before distributing prebuilt images, collect native library notices and corresponding source/rebuild information for the exact binaries, and verify LGPL replacement/relinking obligations. See [sharp licensing](https://sharp.pixelplumbing.com/install/#licensing) and [sharp-libvips sources](https://github.com/lovell/sharp-libvips). This remains a release review item.
- Lightning CSS and axe-core declare MPL-2.0; source modifications to MPL-covered files require appropriate source availability when distributed. See [Mozilla’s FAQ](https://www.mozilla.org/en-US/MPL/2.0/FAQ/). They are build/lint dependencies here.
- caniuse-lite declares CC-BY-4.0, requiring attribution when its licensed material is redistributed. Preserve its notice. One nested minimatch declares BlueOak-1.0.0; preserve that license too.
- Python-2.0, BSD, ISC, CC0, MIT-0 and 0BSD also occur in the transitive tree. See the JSON inventory for exact versions and dependency paths.
- Docker base images (Node/Debian and PostgreSQL), their OS packages, and code vendored inside npm distributions require separate artifact-level review before publishing images. This scan does not assert blanket compatibility or legal clearance.

## Project license

The owner selected **Apache-2.0** on 2026-12-05. See [LICENSE](../LICENSE) and [NOTICE](../NOTICE). This applies to the Community Edition source in this repository; third-party dependencies remain subject to their own licenses. It does not change the separately managed hosted application's licensing.
