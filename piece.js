/* piece.js: one piece out of a long file.
 * A city is some two hundred and fifty squares, kept end to end in a few files, so
 * the whole guide is a folder you can drag. map.json says where each square begins.
 * A host is asked for just that stretch. One that cannot do that sends the whole
 * file; then it is kept in memory and cut here. */
(function (root) {
'use strict';
const whole = new Map();
// A square is a PNG from its first byte to its last. If the host still has another
// version of the file, the stretch begins and ends elsewhere, and is not used
const sound = (file, b) => { if (b.byteLength < 24) return false; if (!/(^|\/)map\//.test(file)) return true; const v = new DataView(b), a = v.getUint32(0), z = v.getUint32(b.byteLength - 4); return (a === 0x89504e47 && z === 0xae426082) || (a === 0x4e4d4b31 && z === 0x454e442e); };      // or a piece of the small streets, NMK1 to END.
root.piece = async (file, from, size) => {
  const cut = async () => { const b = (await whole.get(file)).slice(from, from + size); if (b.byteLength !== size || !sound(file, b)) throw new Error('not whole'); return b; };
  if (whole.has(file)) return cut();
  const r = await fetch(file + (file.includes('?') ? '&' : '?') + 'at=' + from + '-' + size, { headers: { Range: 'bytes=' + from + '-' + (from + size - 1) } });
  if (!r.ok) throw new Error('not there');
  if (r.status === 206 || r.headers.get('X-Piece')) { const b = await r.arrayBuffer(); if (b.byteLength !== size || !sound(file, b)) throw new Error('not whole'); return b; }
  if (whole.has(file)) { if (r.body) r.body.cancel(); return cut(); }
  const all = r.arrayBuffer(); whole.set(file, all); all.catch(() => whole.delete(file)); return cut();
};
})(self);
