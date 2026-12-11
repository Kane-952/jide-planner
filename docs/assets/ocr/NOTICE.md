# OCR assets

These files are served on demand, from the same origin as the app.

| Package | Version | Distributed files |
| --- | --- | --- |
| [tesseract.js](https://github.com/naptha/tesseract.js) | 6.0.1 | Browser bundle, worker and license notices |
| [tesseract.js-core](https://github.com/naptha/tesseract.js-core) | 6.0.0 | Non-SIMD LSTM WebAssembly loader with embedded binary |
| [tesseract.js-data](https://github.com/naptha/tessdata) | chi_sim 1.0.0 and eng 1.0.0 | 4.0.0_best_int Simplified Chinese and English trained data |

The bundles and language data were extracted from their versioned npm tarballs after SHA-512 integrity verification. Tesseract.js and the core distribution include their Apache-2.0 license files here. The [Tesseract language data](https://github.com/tesseract-ocr/tessdata_best) is distributed under Apache-2.0. See the retained bundle notices for included dependencies.
