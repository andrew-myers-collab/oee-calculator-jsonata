'use strict';
// CSV text to JSON: { path, header, rows: [{ line, cells }] }.
// Quoted fields, doubled quotes, CRLF, and a UTF-8 byte order mark are handled.
// Blank lines are skipped. `line` is the file line where the record ends.

function records(text) {
  const out = [];
  let row = [];
  let field = '';
  let quoted = false; // inside a quoted field
  let touched = false; // the record has a delimiter or a quote
  let line = 1;
  const endRecord = () => {
    row.push(field);
    if (touched || row.length > 1 || row[0] !== '') out.push({ line, values: row });
    row = [];
    field = '';
    touched = false;
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else { if (ch === '\n') line++; field += ch; }
    } else if (ch === '"') { quoted = true; touched = true; }
    else if (ch === ',') { row.push(field); field = ''; touched = true; }
    else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      endRecord();
      line++;
    } else field += ch;
  }
  if (field !== '' || row.length > 0 || touched) endRecord();
  return out;
}

function parseCsv(text, path) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const [head, ...rest] = records(text);
  const header = head ? head.values : [];
  const rows = rest.map(({ line, values }) => {
    const cells = {};
    header.forEach((name, i) => { cells[name] = values[i] ?? ''; });
    return { line, cells };
  });
  return { path, header, rows };
}

module.exports = { parseCsv };
