// Text made safe to put inside HTML or XML, as element text or an attribute value in double quotes. One copy for the whole
// app (the Infodrawer, the Shelf, Move to Binder, the start-screen quote, Final Draft export), so they all escape alike; it takes
// any value (a scene number can be a number) and turns it into text first.
export const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
// Characters XML can't hold at all (control characters a paste can bring, a half of a broken emoji): an app reading a file
// with one refuses the whole file, so the Final Draft and Word exports take them out
export const NOT_XML=/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
export const escXml=s=>esc(String(s).replace(NOT_XML,''));
