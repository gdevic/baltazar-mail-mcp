// ---------- AI access ----------
// Appended to the app's compose.js by this repository's build (tools/build.js): it stands inside
// that module and uses its functions by name, and the app's own source has none of it. It hands
// mcp.js the composer's conversion of HTML to plain text, the choices its toolbar offers, and
// what an assistant's draft needs of the open composer: to put its recipients, subject and text
// into a message it opened, to read the message the user is writing, to add to it, to change the
// user's own text in it anywhere, to attach files and take attachments off, to add recipients, to
// save to Drafts, and to tell whether the open message is one it opened that the user has not
// changed since. The signature and a quoted or forwarded message are never changed here, no
// recipient is taken off a message, and its subject is set only as it opens. Nothing here sends
// a message or discards one.
// uses: $ api draft dirty fields accounts editorSafe toText saveNow splitQuote CARET_HOLD withFiles renderFiles carried FORE BACK fontEntry
// watches: openNow saveNow renderFiles extractInline close shut
{
  // ---------- whose text is whose ----------
  // An assistant's text goes into the user's own text, and changes only that: never the
  // signature, a forwarded message or the words of a quoted original, which would then read as
  // someone else's; a caret inside a quoted original splits the quote there, as Enter splits it,
  // and added text stands between its parts.
  //
  // A draft that was saved and opened again is not as the composer first made it: each save put
  // the whole message into one more block, and the provider may have renamed the classes that
  // tell the signature and the quoted original. So nothing here rests on those names alone. A
  // line is found from the page as it is laid out: text runs on to a line break or to the next
  // block. A quoted original is told by the rule down its left side, which openNow gives it and
  // an indent lacks, and a forwarded message by the line openNow puts above it.
  const FORWARDED = "---------- Forwarded message ----------";
  const plain = s => s.replaceAll(CARET_HOLD, "").replace(/\s+/g, " ").trim();
  const blank = n => n.nodeType === 3 ? !n.data.trim() : n.nodeType !== 1 || (!n.textContent.trim() && !n.matches("img, hr, table") && !n.querySelector("img, hr, table"));
  const blocky = n => n.nodeType === 1 && /^(block|list-item|table|flex|grid)/.test(getComputedStyle(n).display);
  const isQuote = b => !!b.closest(".ymq") || b.style.borderLeftStyle === "solid";
  const BLOCKS = "div, p, ul, ol, li, table, blockquote, pre, h1, h2, h3, h4, hr";
  // The nodes an assistant put into a message, so that what it adds next at the same place
  // follows them.
  const added = new WeakSet();

  // Whose text is whose in the message as it is now: its signature, a forwarded message, the
  // outermost quoted original around a node (quoteOf), the block a node stands in (blockOf),
  // whether a block is the line that introduces a quoted original ("... wrote:"), whether a node
  // is in the user's own text (own), whether an element is shown at all (shows), and where the
  // line that a node stands in ends (lineEnd).
  function parts(ed) {
    const signature = ed.querySelector(".ymsig");
    let forward = null;
    for (let walk = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT), t; (t = walk.nextNode());) if (t.data.includes(FORWARDED)) { forward = t.parentElement === ed ? null : t.parentElement; break; }
    const quoteOf = n => { let out = null; for (let b = n.closest("blockquote"); b && b !== ed && ed.contains(b); b = b.parentElement.closest("blockquote")) if (isQuote(b)) out = b; return out; };
    const blockOf = n => { let b = n.nodeType === 1 ? n : n.parentElement; while (b !== ed && !blocky(b)) b = b.parentElement; return b; };
    const introduces = b => {
      if (b === ed || !/wrote:\s*$/.test(b.textContent)) return false;
      let after = b.nextSibling;
      while (after && blank(after)) after = after.nextSibling;
      return !!after && after.localName === "blockquote" && isQuote(after);
    };
    const own = n => { const el = n.nodeType === 1 ? n : n.parentElement; return !el.closest(".ymsig") && !forward?.contains(el) && !quoteOf(el) && !introduces(blockOf(n)); };
    const shows = el => el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true, checkOpacity: true, checkVisibilityCSS: true }) ?? true;
    // Where the line that a node stands in ends: last is the line's last node, which tells one
    // line from another. A list or a table is not broken into: its line ends after the whole.
    const lineEnd = node => {
      const block = blockOf(node);
      let outer = null;
      for (let up = block.closest("ul, ol, table"); up && up !== ed && ed.contains(up); up = up.parentElement.closest("ul, ol, table")) outer = up;
      if (outer) return { last: outer, parent: outer.parentNode, next: outer.nextSibling };
      if (node === block) return block === ed ? { last: ed, parent: ed, next: null } : { last: block, parent: block.parentNode, next: blank(block) ? block : block.nextSibling };
      let last = node;
      while (last.parentNode !== block) last = last.parentNode;
      while (last.localName !== "br" && last.nextSibling && !blocky(last.nextSibling)) last = last.nextSibling;
      // The last line of a block that holds lines only ends where the block does; an empty one
      // takes the text in its place and then follows it.
      let rest = last.nextSibling;
      while (rest && rest.nodeType === 3 && !rest.data.trim()) rest = rest.nextSibling;
      if (block !== ed && !rest && ![...block.children].some(blocky)) return { last, parent: block.parentNode, next: blank(block) ? block : block.nextSibling };
      return { last, parent: block, next: last.nextSibling };
    };
    return { signature, forward, quoteOf, blockOf, introduces, own, shows, lineEnd };
  }

  // Where the user's own text ends, as [parent, next]: before the signature, the forwarded
  // message or the first quoted original, whichever comes first, and before the empty lines
  // above it; at the end of a message that has none. A quoted original is taken with the line
  // that introduces it and with each block that holds nothing else before it.
  function ownEnd(ed) {
    const { signature, forward } = parts(ed);
    let quoted = [...ed.querySelectorAll("blockquote")].find(b => isQuote(b) && !forward?.contains(b)) || null;
    while (quoted && quoted.parentNode !== ed) {
      const all = [...quoted.parentNode.childNodes], before = all.slice(0, all.indexOf(quoted)).filter(n => !blank(n));
      if (before.length > 1 || (before.length === 1 && !/wrote:\s*$/.test(before[0].textContent))) break;
      quoted = quoted.parentNode;
    }
    const mark = [signature, forward, quoted].filter(Boolean).reduce((a, b) => (!a || (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_PRECEDING)) ? b : a, null);
    let next = mark;
    const parent = mark ? mark.parentNode : ed;
    for (let before; (before = next ? next.previousSibling : parent.lastChild) && blank(before);) next = before;
    return [parent, next];
  }

  // ---------- where added text goes ----------
  // As lines of their own, after a line of the user's own text: the one the caret is in, or the
  // one the assistant names. [parent, next]: the text goes into parent, before next (at its end
  // when there is none). want: the words that name the line to write after, or null for the line
  // the caret is in. Throws, and changes nothing, when the words name no line of the user's own,
  // or several.
  function spot(ed, want) {
    const said = (want || "").slice(0, 80);
    const { forward, quoteOf, blockOf, introduces, own, shows, lineEnd } = parts(ed);
    const place = end => { let next = end.next; while (next && added.has(next)) next = next.nextSibling; return [end.parent, next]; };

    if (want != null) {
      const lines = new Map();
      for (let walk = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT), t; (t = walk.nextNode());) {
        if (!own(t) || !shows(t.parentElement)) continue;
        const end = lineEnd(t), line = lines.get(end.last) || { ...end, text: "" };
        line.text += t.data;
        lines.set(end.last, line);
      }
      const hits = [...lines.values()].filter(l => plain(l.text).includes(want));
      if (hits.length > 1) throw new Error(`More than one line of what the user wrote has "${said}". Give more of the line, so that it names one.`);
      if (!hits.length) {
        throw new Error(plain(ed.textContent).includes(want) ? `"${said}" is in the signature or in a quoted or forwarded message, not in what the user wrote. What is added goes into the user's own text: name a line of that, or none.`
          : `What the user wrote has no line with "${said}". read_composer shows the message as it is.`);
      }
      return place(hits[0]);
    }

    // The caret's place at its deepest: a place between an element's children is the start of
    // the child after it, or the end of the last child.
    const sel = getSelection(), caret = sel.rangeCount ? sel.getRangeAt(0) : null;
    let node = caret && ed.contains(caret.endContainer) ? caret.endContainer : null, offset = caret?.endOffset || 0;
    while (node && node.nodeType === 1 && node.childNodes.length) {
      const last = offset >= node.childNodes.length;
      node = last ? node.lastChild : node.childNodes[offset];
      offset = !last ? 0 : node.nodeType === 3 ? node.data.length : node.childNodes.length;
    }
    // a selection that ends at the very start of a line ended with the line before it
    if (node && !caret.collapsed && offset === 0) {
      let before = null;
      for (let walk = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT), t; (t = walk.nextNode()) && t !== node && !(t.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_PRECEDING);) if (t.data.trim() && caret.intersectsNode(t)) before = t;
      if (before) { node = before; offset = before.data.length; }
    }
    // A caret at the very start of the message is where the composer put it when the message
    // opened, not where the user chose to write.
    let first = ed;
    while (first.firstChild) first = first.firstChild;
    const chosen = node && !(caret.collapsed && node === first && offset === 0);
    const el = node && (node.nodeType === 1 ? node : node.parentElement);
    if (chosen && !el.closest(".ymsig") && !forward?.contains(el)) {
      const quote = quoteOf(el);
      if (quote) {
        sel.collapseToEnd();
        splitQuote(quote, sel);      // leaves the caret in an empty line between the two parts
        return [sel.anchorNode.parentNode, sel.anchorNode];
      }
      if (!introduces(blockOf(node))) return place(lineEnd(node));
    }
    // elsewhere: after the user's own text
    return ownEnd(ed);
  }

  // ---------- the user's own text, as an assistant names words in it ----------
  // The user's own text as read_composer gives it, in one string (text), with the place on the
  // page of each of its characters (at). Each line's words stand in order, and each run of
  // spaces and line breaks, and the break between two lines, is one space. A list's item begins
  // with the mark plain text gives it ("• ", "1. "), which is no place of the page (null). A
  // picture is its marker (picture), whose first character stands for the place before the
  // picture and whose last for the place after it. What is not the user's own, or is not shown,
  // is a character no words have (BAR), so that no words can be named across it.
  const BAR = "\u0000";
  function ownText(ed, picture) {
    const { own, shows, lineEnd } = parts(ed);
    let text = "", line = null;
    const at = [], items = new Set();
    const put = (s, where) => { for (let i = 0; i < s.length; i++) { text += s[i]; at.push(typeof where === "function" ? where(i) : where); } };
    const space = where => { if (text && !text.endsWith(" ") && !text.endsWith(BAR)) put(" ", where); };
    const bar = () => { if (!text.endsWith(BAR)) put(BAR, null); line = null; };
    for (let walk = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT), n; (n = walk.nextNode());) {
      const img = n.localName === "img";
      if (n.nodeType === 1 && !img) { if (n.localName === "br" && line) space(null); continue; }
      if (!img && !n.data.length) continue;
      const el = img ? n : n.parentElement;
      if (!own(n) || !shows(el)) { if (img || n.data.trim()) bar(); continue; }
      const end = lineEnd(n).last;
      if (line && end !== line) space(null);
      line = end;
      const li = el.closest("li");
      if (li && ed.contains(li) && !items.has(li)) {
        items.add(li);
        space(null);
        const list = li.parentElement;
        put(list?.localName === "ol" ? `${[...list.children].filter(c => c.localName === "li").indexOf(li) + 1}. ` : "• ", null);
      }
      if (img) {
        const said = picture(n);
        put(said, i => ({ img: n, first: i === 0, last: i === said.length - 1 }));
        continue;
      }
      for (let i = 0; i < n.data.length; i++) {
        const ch = n.data[i];
        if (ch === CARET_HOLD) continue;
        if (/\s/.test(ch)) space({ node: n, offset: i }); else put(ch, { node: n, offset: i });
      }
    }
    return { text, at };
  }
  // The range of the page that the characters from up to to stand for, or null where it begins or
  // ends in a mark that is no place of the page, or inside a picture's marker.
  function rangeAt({ at }, from, to) {
    const a = at[from], b = at[to - 1];
    if (!a || !b || (a.img && !a.first) || (b.img && !b.last)) return null;
    const r = document.createRange();
    if (a.img) r.setStartBefore(a.img); else r.setStart(a.node, a.offset);
    if (b.img) r.setEndAfter(b.img); else r.setEnd(b.node, b.offset + 1);
    return r;
  }
  // The same of a message written as plain text, by the box's own lines: a quoted line (">"),
  // the line that introduces a quote, a forwarded message and the signature (the account's, as
  // openNow put it) are not the user's own; mine tells, character by character, what is. Each
  // character's place is its index in the box.
  function ownBoxText(value) {
    const mine = new Array(value.length).fill(true), lines = value.split("\n");
    let from = 0;
    for (const [i, l] of lines.entries()) {
      if (l.startsWith(">") || (/wrote:\s*$/.test(l) && lines[i + 1]?.startsWith(">"))) mine.fill(false, from, from + l.length);
      from += l.length + 1;
    }
    const forward = value.indexOf(FORWARDED);
    if (forward >= 0) mine.fill(false, forward);
    const acct = accounts.find(a => a.email === $("c-from").value) || accounts[0], sig = acct?.signatureActive && acct.signature ? toText(acct.signature) : "";
    if (sig) {
      const ends = mine.indexOf(false), at = (ends < 0 ? value : value.slice(0, ends)).lastIndexOf(sig);
      if (at >= 0) mine.fill(false, at, at + sig.length);
    }
    let text = "";
    const at = [];
    for (let i = 0; i < value.length; i++) {
      const ch = value[i];
      if (!mine[i]) { if (!text.endsWith(BAR)) { text += BAR; at.push(null); } continue; }
      if (/\s/.test(ch)) { if (text && !text.endsWith(" ") && !text.endsWith(BAR)) { text += " "; at.push(i); } continue; }
      text += ch; at.push(i);
    }
    return { text, at, mine };
  }

  // Where each edit's words stand in the text (from, to): all of them found before any is made.
  // Each must stand there exactly once, and no two may meet. whole: the message's text, to tell
  // words that are only in what is not the user's own.
  const quoted = s => `"${plain(s).slice(0, 60)}"`;
  function locate(model, edits, whole) {
    const found = [];
    for (const e of edits) {
      const want = plain(e.find), hits = [];
      for (let i = model.text.indexOf(want); i >= 0 && hits.length < 2; i = model.text.indexOf(want, i + 1)) hits.push(i);
      if (hits.length > 1) throw new Error(`${quoted(want)} stands more than once in what the user wrote, so nothing was changed. Give more of the words around the place that is meant.`);
      if (!hits.length) {
        throw new Error(plain(whole).includes(want) ? `${quoted(want)} is in the signature or in a quoted or forwarded message, which are not changed, so nothing was changed. Name words of what the user wrote.`
          : `What the user wrote has no ${quoted(want)}, so nothing was changed. read_composer shows the message as it is; name the words as they stand there.`);
      }
      found.push({ from: hits[0], to: hits[0] + want.length, e, want });
    }
    found.sort((x, y) => x.from - y.from);
    for (const [i, f] of found.entries()) if (i && f.from < found[i - 1].to) throw new Error(`The edit for ${quoted(f.want)} meets another edit, so nothing was changed. Give each place once.`);
    return found;
  }

  // ---------- what stands somewhere gives way to what the assistant wrote ----------
  // What range holds gives way to made, a fragment of HTML already cleaned, which may be empty.
  // Words within one line give way within it to what is of one line too. Otherwise the lines
  // range reaches into are replaced as lines: what of the first and of the last is outside it
  // stays, and joins the first and the last line written where those are plain lines. Answers
  // the nodes written (for the tint and for showing them as typed), range (the range that holds
  // them now, or null), and turn, one step for both ways: what stands there now gives way to
  // what stood there before.
  function putOver(ed, range, made) {
    const { blockOf } = parts(ed);
    const standing = nodes => nodes.filter(n => n.isConnected && ed.contains(n));
    // where nothing is written, an empty text holds the place, for putting back what stood there
    const holding = () => [document.createTextNode("")];
    let written, inside, outside;
    if (!made.querySelector(BLOCKS) && blockOf(range.startContainer) === blockOf(range.endContainer)) {
      written = [...made.childNodes];
      outside = [...range.extractContents().childNodes];
      inside = written.length ? written.slice() : holding();
      for (const n of [...inside].reverse()) range.insertNode(n);
    } else {
      // words of one line, in place of several lines, are a line of their own, which joins the
      // lines around it as any plain line does
      if (!made.querySelector(BLOCKS) && (made.textContent.trim() || made.querySelector("img"))) {
        const line = document.createElement("div");
        line.append(...made.childNodes);
        made.append(line);
      }
      const fresh = [...made.childNodes].filter(n => n.nodeType === 1 || n.data.trim());
      written = fresh.slice();
      // The block that holds the lines side by side: not a line itself, nor the inside of a list
      // or a table.
      const isLine = n => blocky(n) && ![...n.children].some(blocky);
      let holder = range.commonAncestorContainer.nodeType === 1 ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement;
      while (holder !== ed && (!blocky(holder) || isLine(holder) || holder.matches("ul, ol, li, table, thead, tbody, tr, td, th"))) holder = holder.parentElement;
      const childOf = n => { while (n.parentNode !== holder) n = n.parentNode; return n; };
      const first = childOf(range.startContainer), last = childOf(range.endContainer);
      // What of the first and of the last is outside the range, as copies: before it, and after it.
      const head = document.createRange(), tail = document.createRange();
      head.setStartBefore(first); head.setEnd(range.startContainer, range.startOffset);
      tail.setStart(range.endContainer, range.endOffset); tail.setEndAfter(last);
      const lead = [...head.cloneContents().childNodes].filter(n => !blank(n)), trail = [...tail.cloneContents().childNodes].filter(n => !blank(n));
      // A plain line takes the words that go on in it: told by its tag here, since what is not
      // in the page yet has no layout to tell it by.
      const plainLine = n => n?.nodeType === 1 && /^(div|p)$/.test(n.localName) && !n.querySelector(BLOCKS);
      const before = lead.at(-1), after = trail[0];
      if (plainLine(before) && plainLine(fresh[0])) {
        const words = [...fresh[0].childNodes];
        before.append(...words);
        written.splice(0, 1, ...words);
        fresh.shift();
      }
      if (plainLine(after) && plainLine(fresh.at(-1))) {
        const line = fresh.at(-1), words = [...line.childNodes];
        line.append(...after.childNodes);
        written.splice(written.indexOf(line), 1, ...words);
        trail.shift();
      } else if (plainLine(after) && !fresh.length && plainLine(before)) { before.append(...after.childNodes); trail.shift(); }
      outside = [];
      for (let n = first; n; n = n.nextSibling) { outside.push(n); if (n === last) break; }
      inside = [...lead, ...fresh, ...trail];
      if (!inside.length) inside = holding();
      const next = last.nextSibling;
      for (const n of outside) n.remove();
      for (const n of inside) holder.insertBefore(n, next);
    }
    const rangeOf = () => {
      const now = standing(written);
      if (!now.length) return null;
      const r = document.createRange();
      r.setStartBefore(now[0]); r.setEndAfter(now.at(-1));
      return r;
    };
    const turn = () => {
      const there = standing(inside);
      if (!there.length) throw new Error("What the assistant put there is no longer in the message.");
      for (const n of outside) there[0].parentNode.insertBefore(n, there[0]);
      for (const n of there) n.remove();
      [inside, outside] = [outside, there];
    };
    return { written, range: rangeOf, turn };
  }
  const rangeOver = nodes => {
    if (!nodes.length) return null;
    const r = document.createRange();
    r.setStartBefore(nodes[0]); r.setEndAfter(nodes.at(-1));
    return r;
  };

  // ---------- what an assistant did can be taken back ----------
  // undo and redo, for the message the change was made in and while that is the one being
  // written (alive), in the format it was made in unless the change is of none (anyFormat: the
  // recipients); each saves as the composer's own autosave does. back and again are the
  // changes themselves, for together. range answers the range of the editor that holds what was
  // written now, or null when none of it is there (or the message is written as plain text).
  function steps(back, again, range = () => null, { anyFormat = false } = {}) {
    const mine = draft, wasHtml = !!draft.html;
    const alive = () => draft === mine;
    const step = change => async () => {
      if (!alive()) throw new Error("The message it was written into is no longer being written.");
      if (!anyFormat && !!draft.html !== wasHtml) throw new Error("The message was switched between formatted and plain text since, so what was written was left as it is.");
      change();
      dirty = true;
      await saveNow(true, { tick: true });
    };
    return { undo: step(back), redo: step(again), alive, range, back, again };
  }
  // Several changes of one command as one step: taken back the last first.
  const together = list => steps(() => { for (const p of [...list].reverse()) p.back(); }, () => { for (const p of list) p.again(); });
  // For lines put into the editor. Taken back: the lines still in the message leave it, with
  // whatever the user has changed in them since, and where they stood is kept for putting them
  // back. A quote that was split for them stays split.
  function linesPut(ed, nodes) {
    let taken = null, stood = null;
    const there = () => nodes.filter(n => n.isConnected && ed.contains(n));
    return steps(() => {
      taken = there();
      if (!taken.length) throw new Error("What was written is no longer in the message.");
      stood = [taken[0].parentNode, taken[0].previousSibling, taken.at(-1).nextSibling];
      for (const n of taken) n.remove();
    }, () => {
      const [to, before, behind] = stood || [];
      if (!to?.isConnected || !ed.contains(to)) throw new Error("The place it was written at is no longer in the message.");
      const at = behind?.parentNode === to ? behind : before?.parentNode === to ? before.nextSibling : null;
      for (const n of taken) to.insertBefore(n, at);
    }, () => rangeOver(there()));
  }
  // For text put into the plain text box at a place. Taken back where it is found: at its place,
  // or wherever it stands alone once the user has written above it.
  function textPut(box, at, put) {
    return steps(() => {
      const found = box.value.slice(at, at + put.length) === put ? at : box.value.indexOf(put);
      if (found < 0 || (found !== at && box.value.indexOf(put, found + 1) >= 0)) throw new Error("What was written has been changed since, so it was left as it is.");
      at = found;
      box.setRangeText("", at, at + put.length, "preserve");
    }, () => { at = Math.min(at, box.value.length); box.setRangeText(put, at, at, "preserve"); });
  }
  // For the box's whole text: what it holds now gives way to what it held, while it is unchanged.
  function boxTurned(box, was) {
    let now = box.value, other = was;
    const turn = () => {
      if (box.value !== now) throw new Error("The message has been changed since, so it was left as it is.");
      box.value = other;
      [now, other] = [other, now];
    };
    return steps(turn, turn);
  }

  // ---------- attachments ----------
  // The files an assistant attached, which the Attached row marks as the text it wrote is
  // tinted, until the user saves the message. The row is drawn anew by renderFiles at each
  // change, and marked again each time.
  const aiFiles = new Set();
  const markFiles = () => { for (const a of $("c-filelist").querySelectorAll("a[data-i]")) a.parentElement.classList.toggle("mcp-added", aiFiles.has(draft?.files[Number(a.dataset.i)])); };
  new MutationObserver(markFiles).observe($("c-filelist"), { childList: true });
  // The attachments that names name, each found once among the files attached and the
  // attachments a forward carries; and whether what is added (bytes more) fits the message.
  function attachmentsNamed(names) {
    return names.map(name => {
      const all = [...draft.files.filter(f => f.name === name).map(f => ["files", f, f.size]), ...draft.refs.filter(r => r.filename === name).map(r => ["refs", r, r.size || 0])];
      if (all.length !== 1) throw new Error(all.length ? `More than one attachment is named "${name.slice(0, 80)}", so nothing was changed. The user can take off the one they mean in the mail tab.` : `The message has no attachment named "${name.slice(0, 80)}", so nothing was changed. read_composer lists its attachments.`);
      return all[0];
    });
  }
  function room({ bytes = 0, remove = [] }) {
    const freed = attachmentsNamed(remove).reduce((s, [, , size]) => s + size, 0), limit = api.LIMITS.messageBytes;
    if (carried() - freed + bytes > limit) throw new Error(`A message carries at most ${Math.round(limit / 1048576)} MB of attachments and pictures, and this would take it over, so nothing was changed.`);
  }

  // ---------- recipients ----------
  // The recipients an assistant added to a message being written, which their fields mark as the
  // text it wrote is tinted, until the user saves the message. A field draws its recipients anew
  // at each change, in the order of its list, and they are marked again each time.
  const KINDS = ["to", "cc", "bcc"];
  let aiPeople = new WeakSet();
  const markPeople = () => { for (const k of KINDS) for (const [i, chip] of [...$(`c-${k}`).querySelectorAll(".chip")].entries()) chip.classList.toggle("mcp-added", aiPeople.has(fields[k]?.list[i])); };
  for (const k of KINDS) new MutationObserver(markPeople).observe($(`c-${k}`), { childList: true });
  // The fields drawn again, and the rows of Cc and Bcc shown once either holds someone.
  function showPeople() {
    for (const k of KINDS) fields[k].render();
    if (!fields.cc.isEmpty() || !fields.bcc.isEmpty()) for (const id of ["c-cc-row", "c-bcc-row"]) $(id).classList.remove("hidden");
  }

  // ---------- a message of the assistant's own ----------
  // A message an assistant opened is the assistant's to put away while nothing of it has been
  // changed since: the assistant's next message then opens in its place, as the composer opens
  // any message over another, with the one before in Drafts. What tells is all the message
  // holds (held), against what it held when the assistant last left it (own). made: the
  // assistant wrote the message itself (a new one, a reply, a forward), so what it adds to it
  // later leaves it the assistant's; a saved draft it opened is someone's writing, and what the
  // assistant changes in that stays open, marked, for the user.
  let own = null;
  const held = () => JSON.stringify([draft.html ? $("c-editor").innerHTML : $("c-text").value, $("c-from").value, $("c-subject").value,
    KINDS.map(k => [fields[k].list.map(a => [a.name, a.email]), fields[k].input.value]), draft.files.map(f => [f.name, f.size]), draft.refs.map(r => r.filename)]);

  import("./mcp.js").then(m => m.composer({
    toText,
    // What the toolbar offers, which is what an assistant's HTML may use: the colours of its
    // palettes, its sizes, and the entry of its list for a font (null for a font not there).
    toolbar: { fore: FORE, back: BACK, sizes: () => [...$("c-size").options].map(o => Number(o.value)).filter(Boolean), font: fontEntry },
    formatted: () => !!draft?.html,
    together,
    // What the assistant wrote goes on top, above the signature and the quoted original the
    // composer opened with. Recipients given replace those it worked out; html is cleaned as
    // anything put into the editor is. Answers as add does; with no text to put in, wrote is null
    // and there is nothing to take back.
    fill({ to, cc, bcc, subject, html, text }) {
      if (to) fields.to.set(to);
      if (cc) fields.cc.set(cc);
      if (bcc) fields.bcc.set(bcc);
      if (!fields.cc.isEmpty() || !fields.bcc.isEmpty()) for (const id of ["c-cc-row", "c-bcc-row"]) $(id).classList.remove("hidden");
      if (subject != null) $("c-subject").value = subject;
      dirty = true;
      if (!draft.html) {
        const box = $("c-text"), put = `${text}\n`;
        box.value = put + box.value;
        return { wrote: null, ...(text.trim() ? textPut(box, 0, put) : {}) };
      }
      const ed = $("c-editor"), made = document.createElement("template");
      made.innerHTML = editorSafe(html);
      const nodes = [...made.content.childNodes];
      ed.insertBefore(made.content, ed.firstChild);
      for (const n of nodes) added.add(n);
      if (!nodes.some(n => n.textContent.trim() || n.nodeType === 1 && (n.matches("img") || n.querySelector("img")))) return { wrote: null };
      return { wrote: rangeOver(nodes), ...linesPut(ed, nodes) };
    },
    // What the assistant wrote goes into the message the user is writing (see spot, above, for
    // where), and nothing else of the message changes: the user's own text, the recipients and
    // the subject stay as they are. after: words that name the line to write after, in place of
    // the caret's; spaces and line breaks in them count as one space. A message written as plain
    // text takes it the same way, by its own lines: one that begins with ">" is quoted, and is
    // not the user's own. Where nothing can be put in, nothing is changed, and the error says why.
    // Answers the range of the editor that holds what was put in (wrote, which mcp.js shows as if
    // typed; null for a message written as plain text), and what steps answers, for taking it out
    // of the message again.
    add({ html, text, after = null }) {
      const want = after == null ? null : plain(after), said = (want || "").slice(0, 80);
      if (want === "") throw new Error("after names a line by its words, and was given none.");
      if (draft.html) {
        const ed = $("c-editor"), made = document.createElement("template");
        made.innerHTML = editorSafe(html);
        const nodes = [...made.content.childNodes];
        if (!nodes.length) throw new Error("Nothing to add: nothing is left of the body once it is cleaned.");
        const [parent, next] = spot(ed, want);
        parent.insertBefore(made.content, next);
        for (const n of nodes) added.add(n);
        dirty = true;
        return { wrote: rangeOver(nodes), ...linesPut(ed, nodes) };
      }
      const box = $("c-text"), value = box.value;
      let at, put;
      if (want != null) {
        const ends = [];
        let from = 0;
        for (const line of value.split("\n")) { if (!line.startsWith(">") && plain(line).includes(want)) ends.push(from + line.length); from += line.length + 1; }
        if (ends.length > 1) throw new Error(`More than one line of what the user wrote has "${said}". Give more of the line, so that it names one.`);
        if (!ends.length) throw new Error(plain(value).includes(want) ? `"${said}" is in a quoted message, not in what the user wrote. Name a line of the user's own, or none.` : `What the user wrote has no line with "${said}". read_composer shows the message as it is.`);
        at = ends[0]; put = `\n${text}`;
      } else {
        // After the line the caret is in; an empty line takes the text and then follows it. A
        // box that never had the caret holds it at its end: the text then goes on top.
        const caret = document.activeElement !== box && box.selectionStart === value.length ? 0 : box.selectionStart ?? 0;
        const from = value.lastIndexOf("\n", caret - 1) + 1, eol = value.indexOf("\n", caret), to = eol < 0 ? value.length : eol;
        [at, put] = from === to ? [from, `${text}\n`] : [to, `\n${text}`];
      }
      box.setRangeText(put, at, at, "preserve");
      dirty = true;
      return { wrote: null, ...textPut(box, at, put) };
    },
    // The user's own text in the message being written is changed wherever the edits say, with
    // no need of a selection, and nothing else of the message is: not the signature, nor a
    // quoted or forwarded message. Each edit names words of the user's own text (find) and what
    // is to stand in their place: html, cleaned HTML for the editor, and text, the same as plain
    // text for the box. The words may run over any number of lines and paragraphs, and spaces and
    // line breaks in them count as one space; a picture is named by its marker (picture: the
    // marker of a picture element, as read_composer shows it). Each must stand exactly once in
    // the user's own text, and no two edits may meet. All are found before any is made: where one
    // cannot be, nothing is changed, and the error says which and why. What goes in may be empty,
    // which takes the words out.
    // The edits are made from the last to the first, and the text read again before each: what
    // comes before an edit is as it was, so each is still where it was found. Answers how many
    // were made (made), the ranges that hold what was put in (ranges), and what steps answers:
    // undo puts back all that stood there.
    edit(edits, picture) {
      if (!draft.html) {
        const box = $("c-text"), was = box.value, model = ownBoxText(was), found = locate(model, edits, was);
        let now = was;
        for (const f of [...found].reverse()) now = now.slice(0, model.at[f.from]) + f.e.text + now.slice(model.at[f.to - 1] + 1);
        box.value = now;
        dirty = true;
        return { made: found.length, ...boxTurned(box, was), ranges: () => [] };
      }
      const ed = $("c-editor"), model = ownText(ed, picture), found = locate(model, edits, ed.innerText);
      for (const f of found) if (!rangeAt(model, f.from, f.to)) throw new Error(`The edit for ${quoted(f.want)} begins or ends inside the mark of a list's item or of a picture, so nothing was changed. Name whole words, or a picture's whole marker.`);
      const done = [];
      try {
        for (let i = found.length - 1; i >= 0; i--) {
          const range = rangeAt(i === found.length - 1 ? model : ownText(ed, picture), found[i].from, found[i].to);
          if (!range) throw new Error("The message changed while the edits were made, so none of them was kept.");
          const made = document.createElement("template");
          made.innerHTML = editorSafe(found[i].e.html);
          done.push(putOver(ed, range, made.content));
        }
      } catch (e) { for (const d of [...done].reverse()) d.turn(); throw e; }
      dirty = true;
      // one step for both ways, for every place still there: taken back in the order opposite
      // to the one they were made in, and made again in that one
      let made = true;
      const turn = () => {
        let turned = 0;
        for (const d of made ? [...done].reverse() : done) { try { d.turn(); turned++; } catch { /* that place is gone */ } }
        made = !made;
        if (!turned) throw new Error("None of what was changed is in the message any more.");
      };
      return { made: done.length, ...steps(turn, turn), ranges: () => done.map(d => d.range()).filter(Boolean) };
    },
    // All of the user's own text above the signature and the quoted or forwarded message gives
    // way to what the assistant wrote (html, cleaned as anything put into the editor is; text,
    // the same as plain text for the box), from its first word to its last, in whatever form; the
    // empty lines around it stay. Text the user wrote between the parts of a quote is not in it.
    // Where the user has written nothing yet, what the assistant wrote goes where continue would
    // put it. Answers as add does; undo puts back what stood there, as it was.
    rewrite({ html, text }) {
      if (!draft.html) {
        const box = $("c-text"), was = box.value, { mine } = ownBoxText(was);
        let end = mine.indexOf(false), first = 0;
        if (end < 0) end = was.length;
        while (first < end && /\s/.test(was[first])) first++;
        let last = end;
        while (last > first && /\s/.test(was[last - 1])) last--;
        // with nothing of the user's own yet, on top, as a message opened by an assistant has it
        if (first === last) box.setRangeText(`${text}\n`, 0, 0, "preserve");
        else box.setRangeText(text, first, last, "preserve");
        dirty = true;
        return { wrote: null, ...boxTurned(box, was) };
      }
      const ed = $("c-editor"), [parent, next] = ownEnd(ed), { own } = parts(ed);
      const above = document.createRange();
      above.setStart(ed, 0);
      if (next) above.setEndBefore(next); else above.setEnd(parent, parent.childNodes.length);
      let first = null, last = null;
      for (let walk = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT), n; (n = walk.nextNode());) {
        if (n.nodeType === 1 ? n.localName !== "img" : !n.data.replaceAll(CARET_HOLD, "").trim()) continue;
        if (!above.intersectsNode(n)) { if (first) break; continue; }
        if (own(n)) { first ||= n; last = n; }
      }
      const made = document.createElement("template");
      made.innerHTML = editorSafe(html);
      if (!first) {
        const nodes = [...made.content.childNodes];
        parent.insertBefore(made.content, next);
        for (const n of nodes) added.add(n);
        dirty = true;
        return { wrote: rangeOver(nodes), ...linesPut(ed, nodes) };
      }
      const range = document.createRange();
      if (first.nodeType === 1) range.setStartBefore(first); else range.setStart(first, first.data.search(/[^\s\u200B]/));
      if (last.nodeType === 1) range.setEndAfter(last); else range.setEnd(last, last.data.replace(/[\s\u200B]+$/, "").length);
      const put = putOver(ed, range, made.content);
      dirty = true;
      return { wrote: put.range(), ...steps(put.turn, put.turn, put.range) };
    },
    // Whether files of bytes more, and attachments named in remove taken off, fit the message;
    // throws, saying why, where they do not, or where remove names an attachment the message does
    // not have, or several.
    room,
    // Files attached (add, File objects), as the Attach button attaches them (a second file of a
    // name already there is given another name, and the same file again is not attached), and
    // attachments taken off (remove, by name), as their × takes them off. What room checks is
    // checked first, and nothing is changed where it fails. Answers the names attached and taken
    // off, and what steps answers: undo takes off what was attached and puts back what was taken
    // off, where it stood.
    files({ add = [], remove = [] }) {
      room({ bytes: add.reduce((s, f) => s + f.size, 0), remove });
      const taken = attachmentsNamed(remove).map(([list, x]) => [list, x, draft[list].indexOf(x)]);
      const off = () => { for (const [list, x] of taken) { const i = draft[list].indexOf(x); if (i >= 0) draft[list].splice(i, 1); } };
      off();
      const had = new Set(draft.files);
      withFiles(draft.files, add);
      const put = draft.files.filter(f => !had.has(f));
      for (const f of put) aiFiles.add(f);
      dirty = true;
      renderFiles();
      const back = () => {
        for (const f of put) { const i = draft.files.indexOf(f); if (i >= 0) draft.files.splice(i, 1); }
        for (const [list, x, i] of [...taken].sort((a, b) => a[2] - b[2])) if (!draft[list].includes(x)) draft[list].splice(Math.min(i, draft[list].length), 0, x);
        renderFiles();
      };
      const again = () => {
        off();
        for (const f of put) { if (!draft.files.includes(f)) draft.files.push(f); aiFiles.add(f); }
        renderFiles();
      };
      return { attached: put.map(f => f.name), detached: taken.map(([list, x]) => list === "files" ? x.name : x.filename), ...steps(back, again) };
    },
    // Recipients added to the message being written (to, cc, bcc: lists of { name, email }, or
    // null): each address that its field does not hold yet, after those it holds. No recipient
    // is taken off, and nothing else of the message changes. Answers the addresses added, by
    // field (added, which is empty where the fields held them all), and what steps answers: undo
    // takes off those of them that are still there, and redo puts back those not there.
    recipients(lists) {
      const put = [];
      for (const k of KINDS) for (const a of lists[k] || []) {
        if (fields[k].list.some(x => x.email.toLowerCase() === a.email.toLowerCase())) continue;
        const one = { name: a.name || "", email: a.email };
        fields[k].list.push(one);
        aiPeople.add(one);
        put.push([k, one]);
      }
      const added = Object.fromEntries(KINDS.map(k => [k, put.filter(([f]) => f === k).map(([, a]) => a.email)]).filter(([, list]) => list.length));
      if (!put.length) return { added };
      showPeople();
      dirty = true;
      const back = () => { for (const [k, one] of put) { const i = fields[k].list.indexOf(one); if (i >= 0) fields[k].list.splice(i, 1); } showPeople(); };
      const again = () => {
        for (const [k, one] of put) if (!fields[k].list.some(x => x.email.toLowerCase() === one.email.toLowerCase())) { fields[k].list.push(one); aiPeople.add(one); }
        showPeople();
      };
      return { added, ...steps(back, again, undefined, { anyFormat: true }) };
    },
    // Whether the Attached row marks a file the assistant attached, or a field a recipient it
    // added; and the marking ended, when the user saves the message.
    marked: () => !!draft && (draft.files.some(f => aiFiles.has(f)) || KINDS.some(k => fields[k].list.some(a => aiPeople.has(a)))),
    unmark: () => { aiFiles.clear(); aiPeople = new WeakSet(); markFiles(); markPeople(); },
    // The open message is the assistant's own from here on, as it stands (mine; made: it wrote
    // the message itself); whether it still is, the one the assistant left with nothing of it
    // changed since (untouched); and whether it is one the assistant wrote itself (made).
    mine: (made = false) => { own = draft ? { draft, held: held(), made } : null; },
    untouched: () => !!draft && own?.draft === draft && own.held === held(),
    made: () => !!draft && own?.draft === draft && own.made,
    // The message being written, as it stands, for an assistant to read; nothing of it is
    // changed. Its text is the editor's HTML (html), or what the plain text box holds (text),
    // with marks put into it: caret where the caret is, or from and to around what is selected.
    // caret tells whether the caret is in the text at all; selected is the text selected there.
    look({ caret: mark, from: opens, to: closes }) {
      const who = f => f.list.map(a => ({ name: a.name || "", email: a.email }));
      const out = { kind: $("c-title").textContent, from: $("c-from").value, to: who(fields.to), cc: who(fields.cc), bcc: who(fields.bcc), subject: $("c-subject").value,
        files: [...draft.files.map(f => f.name), ...draft.refs.map(r => r.filename)], html: null, text: null, caret: false, selected: "" };
      if (draft.html) {
        const ed = $("c-editor"), sel = getSelection(), chosen = sel.rangeCount ? sel.getRangeAt(0) : null, copy = ed.cloneNode(true);
        // the same place in the copy: the way down from the editor, child by child
        const put = (node, offset, words) => {
          const way = [];
          for (let n = node; n !== ed; n = n.parentNode) way.unshift([...n.parentNode.childNodes].indexOf(n));
          const there = document.createRange();
          there.setStart(way.reduce((n, i) => n.childNodes[i], copy), offset);
          there.insertNode(document.createTextNode(words));
        };
        if (chosen && ed.contains(chosen.endContainer)) {
          out.caret = true;
          // the later place first, which leaves the way to the earlier one as it was
          if (chosen.collapsed || !ed.contains(chosen.startContainer)) put(chosen.endContainer, chosen.endOffset, mark);
          else { put(chosen.endContainer, chosen.endOffset, closes); put(chosen.startContainer, chosen.startOffset, opens); out.selected = sel.toString(); }
        }
        out.html = copy.innerHTML;
      } else {
        const box = $("c-text"), start = box.selectionStart ?? 0, end = box.selectionEnd ?? start, v = box.value;
        out.text = end > start ? v.slice(0, start) + opens + v.slice(start, end) + closes + v.slice(end) : v.slice(0, start) + mark + v.slice(start);
        out.caret = true; out.selected = v.slice(start, end);
      }
      return out;
    },
    // Saved to Drafts: "" when it was, else why not. passing: as the composer's own autosave
    // saves, which leaves an address the user is still typing as it is.
    save: (passing = false) => saveNow(true, { tick: passing }),
    savedId: () => draft?.savedId || null,
  })).catch(e => console.error("AI access could not start:", e));
}
