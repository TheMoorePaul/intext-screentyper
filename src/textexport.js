// Export as Text: the screenplay as plain text laid out like its pages, for an email, a text editor, or anyone without
// screenwriting software. Character names, dialogue and transitions sit where they sit in the PDF, made of spaces.
//
// It's the PDF's own layout (pdf.js renderPages: the same pagination, (CONT'D) and (MORE), scene numbers, dual dialogue), read
// back from its grid: Courier is ten characters to the inch, so every piece of text already sits in a column, and every line
// on a line. Pages are separated by a form feed (the character printers start a new page at), with the page number on the
// first line, as the PDF has it. Emphasis, colors and pictures can't be written as plain text: a picture is a line saying so.
//
// InText's own text import (convert.js indentedTextToFountain) reads this back as a screenplay.
import {renderPages,PAGE} from './pdf.js';

const CW=7.2,X0=108;                                                   // a column's width and the left margin, in points (as pdf.js)
const HEADER=36+9;                                                     // where pdf.js prints the page number (HEADER_Y), from the top

export function buildText(items,opts={}){
  // the PDF's layout, in Courier (a custom font or text size moves things off the grid, so the text keeps to it)
  const pages=renderPages(items,{...opts,fonts:{},fontData:{},sizes:{},watermark:null,baseFont:null,colors:null});
  const pad=opts.sceneNums?6:0;                                        // room on the left for scene numbers in the margin
  const out=pages.map(ops=>{
    const lines=[];let num='';
    const put=(ln,col,t)=>{while(lines.length<=ln)lines.push('');let l=lines[ln];if(l.length<col)l+=' '.repeat(col-l.length);lines[ln]=l.slice(0,col)+t+l.slice(col+t.length)};
    for(const o of ops){
      if(o.img){put(o.ln,pad+Math.max(0,Math.round((o.x-X0)/CW)),'[picture: '+o.img.name+']');continue}
      if(o.y!=null){if(Math.round(o.y)===Math.round(PAGE.H-HEADER))num=o.t;continue}   // the page number, in the header
      if(!o.t)continue;
      put(o.ln,pad+Math.round((o.x-X0)/CW),o.t);
    }
    // the page number on a line of its own at the top, flush with the right edge of the text, then a blank line
    const head=num?[' '.repeat(Math.max(0,pad+60-num.length))+num,'']:[];
    return [...head,...lines].map(l=>l.replace(/\s+$/,'')).join('\n').replace(/\n+$/,'');
  });
  return out.join('\n\f')+'\n';
}
