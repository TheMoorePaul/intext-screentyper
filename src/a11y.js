// Accessibility: InText with a keyboard only, and with a screen reader (VoiceOver, NVDA, Narrator, Orca).
//
// The rest of the code builds its menus, lists and dialogs as it always has; this module watches them and adds what a keyboard or
// a screen reader needs, in one place:
//   - dialogs: focus moves into a dialog when it opens, Tab stays inside it, Escape closes it, and focus goes back to where it was;
//   - menus (⋯ and the right-click menu): arrow keys, Home and End move through the items; Escape closes and returns focus;
//   - the start page and the open Infodrawer: Tab stays inside them, as in a dialog;
//   - the Infodrawer: its tabs are real tabs, and every scene, character and file in its list can be reached with Tab and opened with
//     Enter or Space (Shift+F10 or the Menu key opens a file's actions);
//   - roles and states screen readers announce: which tab is selected, whether a menu or a folder is open.
const $=id=>document.getElementById(id);
const FOCUSABLE='button:not([disabled]):not([hidden]),input:not([type=hidden]):not([hidden]):not([disabled]),textarea:not([hidden]):not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"]),[contenteditable="true"]';
const shown=el=>!!el&&!el.hidden&&el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden';
const items=box=>[...box.querySelectorAll(FOCUSABLE)].filter(shown);

// Which button closes each dialog when Escape is pressed (the others close on Escape by themselves)
// Dialogs whose point is typing something (a one-line answer, a new screenplay's title, a new Bible's name): on a touch screen
// these still put the caret in their text field as they open; the rest don't, so the keyboard doesn't cover them uninvited
const TYPE_FIRST=['ask','nsd','mkbd'];
const coarse=matchMedia('(hover: none) and (pointer: coarse)');
const CLOSE={packd:'packX',fontd:'fclose',lookd:'lookX',expd:'expX',updd:'updX',helpd:'helpX',licd:'licX',cardd:'cardX',tpfixd:'tpfixX',auditd:'auditX',bgd:'bgX',nsd:'nsX',fbd:'fbX'};

export function initA11y({editor}){
  // ---- dialogs ----
  // A dialog is "open" while its .modal isn't hidden. Remember what had focus, move focus in, and put it back when it closes.
  const back=new Map();
  // Whether the writer is using a pointer or the keyboard: a dialog opened by a click or tap puts focus on its tab without
  // the focus ring (Help used to open with its first tab outlined, Settings without); a key press brings rings back
  const root=document.documentElement;
  document.addEventListener('pointerdown',()=>root.classList.add('ptr'),true);
  document.addEventListener('keydown',e=>{if(!e.metaKey&&!e.ctrlKey&&!e.altKey)root.classList.remove('ptr')},true);
  const dialogs=[...document.querySelectorAll('.modal')];
  dialogs.forEach(m=>{
    const d=m.querySelector('[role=dialog]')||m;
    d.setAttribute('aria-modal','true');
    const h=d.querySelector('h2');if(h&&!d.hasAttribute('aria-label')&&!d.hasAttribute('aria-labelledby')){if(!h.id)h.id=m.id+'H';d.setAttribute('aria-labelledby',h.id)}
    new MutationObserver(()=>{
      if(!m.hidden&&!back.has(m)){
        back.set(m,document.activeElement);
        // after the dialog has filled itself in: its chosen tab if it has tabs, else its text field, else its first button that isn't Cancel
        requestAnimationFrame(()=>{
          if(m.hidden||m.contains(document.activeElement))return;
          // (on a touch screen, a text field only where typing is what the dialog is for: focusing one there brings up the keyboard)
          const typing=!coarse.matches||TYPE_FIRST.includes(m.id);
          // (a text field: a box to type in, not a checkbox or a radio button, which only look like the first thing to fill in)
          const boxy=e=>/^(TEXTAREA|SELECT)$/.test(e.tagName)||e.tagName==='INPUT'&&!/^(checkbox|radio|range|color|file)$/.test(e.type);
          const f=items(m),pick=f.find(e=>e.getAttribute('role')==='tab'&&e.getAttribute('aria-selected')==='true')||(typing&&f.find(boxy))||f.find(e=>e.classList.contains('pri'))||(typing?f[0]:f.find(e=>!boxy(e)));
          if(pick)pick.focus();
        });
      }else if(m.hidden&&back.has(m)){
        const was=back.get(m);back.delete(m);
        if(was&&document.contains(was)&&shown(was))was.focus();else editor().focus();
      }
    }).observe(m,{attributes:true,attributeFilter:['hidden']});
  });
  const topModal=()=>dialogs.filter(m=>!m.hidden).pop();
  document.addEventListener('keydown',e=>{
    const m=topModal();if(!m)return;
    if(e.key==='Tab'){                                         // Tab and Shift+Tab go round the dialog, never behind it
      const f=items(m);if(!f.length)return;
      const i=f.indexOf(document.activeElement);
      if(e.shiftKey&&(i<=0)){e.preventDefault();f[f.length-1].focus()}
      else if(!e.shiftKey&&(i===f.length-1||i<0)){e.preventDefault();f[0].focus()}
    }else if(e.key==='Escape'&&CLOSE[m.id]){e.preventDefault();$(CLOSE[m.id]).click()}
  });
  // The one-line question dialog: its text field is labeled by the question
  $('askI').setAttribute('aria-labelledby','askT');

  // ---- menus ----
  const menuBtn=$('bMenu'),menu=$('menu'),ctx=$('ctx');
  menuBtn.setAttribute('aria-haspopup','true');menuBtn.setAttribute('aria-controls','menu');menuBtn.setAttribute('aria-expanded','false');
  menu.setAttribute('aria-label','Menu');ctx.setAttribute('role','menu');ctx.setAttribute('aria-label','Actions');
  let ctxBack=null;
  new MutationObserver(()=>{
    menuBtn.setAttribute('aria-expanded',String(!menu.hidden));
    if(!menu.hidden&&!menu.contains(document.activeElement))requestAnimationFrame(()=>{const f=items(menu);if(f[0]&&!menu.hidden)f[0].focus()});
    else if(menu.hidden&&menu.contains(document.activeElement))menuBtn.focus();
  }).observe(menu,{attributes:true,attributeFilter:['hidden']});
  new MutationObserver(()=>{
    ctx.querySelectorAll('button').forEach(b=>b.setAttribute('role','menuitem'));
    if(!ctx.hidden){
      if(!ctxBack||!ctx.contains(ctxBack))ctxBack=ctx.contains(document.activeElement)?ctxBack:document.activeElement;
      requestAnimationFrame(()=>{const f=items(ctx);if(f[0]&&!ctx.contains(document.activeElement))f[0].focus()});
    }else if(ctxBack){const b=ctxBack;ctxBack=null;if(ctx.contains(document.activeElement)||document.activeElement===document.body){if(document.contains(b)&&shown(b))b.focus();else editor().focus()}}
  }).observe(ctx,{attributes:true,attributeFilter:['hidden'],childList:true});
  // Up, Down, Home, End inside either menu (submenus included: they're part of the same list of buttons)
  const rove=(box,e)=>{
    const f=items(box),i=f.indexOf(document.activeElement);if(!f.length)return false;
    const to={ArrowDown:(i+1)%f.length,ArrowUp:(i-1+f.length)%f.length,Home:0,End:f.length-1}[e.key];
    if(to===undefined)return false;
    e.preventDefault();f[to].focus();return true;
  };
  document.addEventListener('keydown',e=>{
    if(!ctx.hidden&&ctx.contains(document.activeElement)){rove(ctx,e);return}
    if(!menu.hidden&&menu.contains(document.activeElement)){
      if(e.key==='Escape'){e.preventDefault();menuBtn.click()}         // closes it; the observer puts focus back on ⋯
      else rove(menu,e);
    }
  });

  // ---- the Infodrawer ----
  const tabs=document.querySelector('#panel .tabs'),list=$('list'),scenesBtn=$('bScenes');
  tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Infodrawer');
  list.setAttribute('role','tabpanel');
  const syncTabs=()=>tabs.querySelectorAll('button').forEach(b=>{b.setAttribute('role','tab');b.setAttribute('aria-selected',String(b.classList.contains('on')));b.setAttribute('aria-controls','list')});
  syncTabs();new MutationObserver(syncTabs).observe(tabs,{attributes:true,subtree:true,attributeFilter:['class']});
  // Left and Right move between the tabs, as in any tab list
  tabs.addEventListener('keydown',e=>{
    const f=[...tabs.querySelectorAll('button')].filter(shown),i=f.indexOf(document.activeElement);
    const to={ArrowRight:(i+1)%f.length,ArrowLeft:(i-1+f.length)%f.length}[e.key];
    if(i<0||to===undefined)return;
    e.preventDefault();f[to].focus();f[to].click();
  });
  // Rows in the list (scenes, headings, characters, files and folders) are drawn as plain blocks; give each one a place in the Tab
  // order and a role, every time the list is redrawn.
  // (.bhn: a Binder's or Bible's name under On Your Shelf, already a button. Folders inside other Binders there only show what's in
  // them, always open, so they're not something to press.)
  const ROWS='.sb,.ch,.fr:not(.ro.dir),.bhn';
  const label=r=>{
    if(r.classList.contains('fr')){const n=r.querySelector('.fn'),dir=r.dataset.dir;return (dir?'Folder ':'')+(n?n.textContent:'')+(r.classList.contains('conflict')?', sync conflict copy':'')+(r.classList.contains('cur')?', open':'')}
    return null;
  };
  const markRows=()=>{
    list.querySelectorAll(ROWS).forEach(r=>{
      if(r.hasAttribute('tabindex'))return;
      r.setAttribute('tabindex','0');r.setAttribute('role','button');
      const l=label(r);if(l)r.setAttribute('aria-label',l);
      if(r.dataset.dir)r.setAttribute('aria-expanded',String(r.classList.contains('open')));
    });
  };
  markRows();new MutationObserver(markRows).observe(list,{childList:true,subtree:true});
  list.addEventListener('keydown',e=>{
    const r=e.target.closest&&e.target.closest(ROWS);if(!r||e.target!==r)return;
    if(e.key==='Enter'||e.key===' '){e.preventDefault();r.click()}
    else if(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10')){       // the row's actions (the same as its ⋯ button)
      e.preventDefault();const mo=r.querySelector('.mo');if(mo)mo.click();
      else{const b=r.getBoundingClientRect();r.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:b.left+20,clientY:b.bottom}))}
    }else if(e.key==='ArrowDown'||e.key==='ArrowUp'){                    // up and down the list without tabbing through ⋯ buttons
      const rows=[...list.querySelectorAll(ROWS)].filter(shown),i=rows.indexOf(r),n=rows[i+(e.key==='ArrowDown'?1:-1)];
      if(n){e.preventDefault();n.focus()}
    }
  });
  // Opening the Infodrawer from the keyboard puts focus on its selected tab; Escape closes it and returns to the ≡ button
  scenesBtn.setAttribute('aria-controls','panel');
  new MutationObserver(()=>{
    const open=document.body.classList.contains('open');
    scenesBtn.setAttribute('aria-expanded',String(open));
    if(open&&document.activeElement===scenesBtn)requestAnimationFrame(()=>{const t=tabs.querySelector('button.on');if(t)t.focus()});
  }).observe(document.body,{attributes:true,attributeFilter:['class']});
  // ---- the start page and the open Infodrawer ----
  // Both cover the Writing Desk, so Tab goes round them the way it goes round a dialog, never to the header or the screenplay behind
  // them (the screenplay keeps Tab for itself, for the next element type, so focus that got there was stuck). Focus that's behind
  // one (as the start page opens over the screenplay) comes back in with the next Tab. A dialog or a menu on top handles its own.
  const splash=$('splash'),panel=$('panel');
  const cover=()=>{
    if(topModal()||!ctx.hidden||!menu.hidden)return null;
    if(shown(splash)&&!splash.classList.contains('closed'))return splash;
    return document.body.classList.contains('open')?panel:null;
  };
  document.addEventListener('keydown',e=>{
    if(e.key!=='Tab'||e.altKey||e.ctrlKey||e.metaKey)return;
    const box=cover();if(!box)return;
    const f=items(box);if(!f.length)return;
    const a=document.activeElement,i=f.indexOf(a);
    let to=null;
    if(!box.contains(a))to=e.shiftKey?f[f.length-1]:f[0];
    else if(e.shiftKey&&i===0)to=f[f.length-1];
    else if(!e.shiftKey&&i===f.length-1)to=f[0];
    if(to){e.preventDefault();e.stopPropagation();to.focus()}
  },true);                                                      // (capture: before the screenplay can take the Tab)
  document.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||!document.body.classList.contains('open')||topModal()||!ctx.hidden||!menu.hidden)return;
    if(!$('panel').contains(document.activeElement))return;
    e.preventDefault();document.body.classList.remove('open');scenesBtn.focus();
  });
}
