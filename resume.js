// Turns an uploaded resume into text, inside the browser
(function (root) {
  async function pdf(buf) {
    const lib = await import('./vendor/pdf.min.mjs');
    lib.GlobalWorkerOptions.workerSrc = new URL('vendor/pdf.worker.min.mjs', location.href).href;
    const doc = await lib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise;
    let out = '';
    for (let i = 1; i <= doc.numPages; i++) out += (await (await doc.getPage(i)).getTextContent()).items.map((t) => t.str + (t.hasEOL ? '\n' : '')).join('') + '\n';
    return out;
  }
  // A .docx is a zip; the text is in word/document.xml
  async function docx(buf) {
    const v = new DataView(buf), b = new Uint8Array(buf);
    let e = b.length - 22;
    while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('not a zip');
    let p = v.getUint32(e + 16, true);
    for (let i = v.getUint16(e + 10, true); i > 0; i--) {
      const len = v.getUint16(p + 28, true), name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + len));
      if (name === 'word/document.xml') {
        const at = v.getUint32(p + 42, true), start = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), data = b.subarray(start, start + v.getUint32(p + 20, true));
        const xml = v.getUint16(p + 10, true) ? await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text() : new TextDecoder().decode(data);
        const doc = new DOMParser().parseFromString(xml, 'application/xml');
        return [...doc.getElementsByTagName('w:p')].map((para) => [...para.getElementsByTagName('*')].map((n) => n.nodeName === 'w:t' ? n.textContent : n.nodeName === 'w:tab' ? '\t' : n.nodeName === 'w:br' ? '\n' : '').join('')).join('\n');
      }
      p += 46 + len + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
    throw new Error('no document');
  }
  const TYPES = { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', txt: 'text/plain' };
  async function read(file) {
    const ext = file.name.split('.').pop().toLowerCase();
    if (!TYPES[ext]) throw new Error('Use a PDF, a Word .docx or a text file.');
    if (file.size > 5e6) throw new Error('That file is over 5 MB, which most application forms refuse.');
    const buf = await file.arrayBuffer();
    let data = '';
    const bytes = new Uint8Array(buf);
    for (let i = 0; i < bytes.length; i += 32768) data += String.fromCharCode(...bytes.subarray(i, i + 32768));
    data = btoa(data); // before pdf.js takes over the buffer
    let text;
    try { text = ext === 'pdf' ? await pdf(buf) : ext === 'docx' ? await docx(buf) : new TextDecoder().decode(buf); } catch { throw new Error('Couldn’t open that file. Try saving it again as a PDF.'); }
    if (text.trim().length < 80) throw new Error('That file has no readable text. It may be a scan; export the resume as a PDF from the program you wrote it in.');
    return { id: crypto.randomUUID(), name: file.name, type: TYPES[ext], data, text, added: Date.now() };
  }
  root.ResumeFile = { read };
})(globalThis);
