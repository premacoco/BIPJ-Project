/* Reads the text of a PDF on the device with pdf.js, in reading order. Nothing leaves the
   browser: the file is parsed in the page and, for the X-Ray, never uploaded anywhere.
   pdf.js hands back positioned text runs; runs that share a baseline become one row, left to
   right, so a business or insurance summary comes through as readable lines. Rotated text
   (a SAMPLE watermark) is left out.
     SHIELD_PDF.readFile(File) -> { pages, text }
   Adapted for SME Shield AI from the same on-device reader used elsewhere in the project. */
(function (global) {
  'use strict';

  function joinCells(cells) {
    let out = '', end = null;
    cells.forEach(cell => {
      const gap = end == null ? 0 : cell.x - end;
      if (end != null) out += gap > 14 ? ' ' : gap > 1.2 ? ' ' : '';
      out += cell.str;
      end = cell.x + cell.w;
    });
    return out.replace(/\s+/g, ' ').trim();
  }

  async function readPdf(lib, data) {
    const doc = await lib.getDocument({ data, isEvalSupported: false, disableFontFace: true, useSystemFonts: false }).promise;
    const pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const tc = await page.getTextContent();
      const upright = it => Math.abs(it.transform[1]) < 0.01 && Math.abs(it.transform[2]) < 0.01;
      const items = tc.items
        .filter(it => it.str && it.str.trim() && upright(it))
        .map(it => ({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width, h: Math.abs(it.transform[3]) || it.height || 8 }));
      items.sort((a, b) => b.y - a.y || a.x - b.x);
      const rows = [];
      items.forEach(it => {
        const row = rows.find(r => Math.abs(r.y - it.y) <= Math.max(2, it.h * 0.4));
        if (row) row.cells.push(it); else rows.push({ y: it.y, cells: [it] });
      });
      rows.forEach(row => { row.cells.sort((a, b) => a.x - b.x); row.text = joinCells(row.cells); });
      rows.sort((a, b) => b.y - a.y);
      pages.push(rows.map(r => r.text).join('\n'));
    }
    return { pages: doc.numPages, text: pages.join('\n') };
  }

  // pdf.js loads the first time a file is added, from a CDN, with the worker run from a local
  // blind copy so parsing stays in this browser. Needs a connection the first time only.
  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  let libLoading = null;
  function loadPdfJs() {
    if (libLoading) return libLoading;
    libLoading = new Promise((resolve, reject) => {
      if (global.pdfjsLib) return resolve(global.pdfjsLib);
      const script = document.createElement('script');
      script.src = PDFJS + 'pdf.min.js';
      script.onload = async () => {
        const lib = global.pdfjsLib;
        try {
          const src = await (await fetch(PDFJS + 'pdf.worker.min.js')).text();
          lib.GlobalWorkerOptions.workerPort = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
        } catch (e) {
          lib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js';
        }
        resolve(lib);
      };
      script.onerror = () => { libLoading = null; reject(new Error('The document reader could not load. Check your connection and try again.')); };
      document.head.appendChild(script);
    });
    return libLoading;
  }

  async function readFile(file) {
    const lib = await loadPdfJs();
    return readPdf(lib, new Uint8Array(await file.arrayBuffer()));
  }

  // A scanned PDF has no text layer: say so instead of reading nothing.
  function looksScanned(result) { return result.text.replace(/\s/g, '').length < 40; }

  global.SHIELD_PDF = { readFile, readPdf, loadPdfJs, looksScanned };
})(typeof window !== 'undefined' ? window : globalThis);
