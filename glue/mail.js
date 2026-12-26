// ---------- AI access ----------
// Appended to the app's mail.js by this repository's build (tools/build.js): it stands inside that
// module and uses its functions by name, and those of the app's other modules, which the build
// imports here; the app's own source has none of it. It hands mcp.js what the bridge needs of the
// mail page: what the folder pane holds and which mailbox each folder is of (the account's own, or
// one the user added to it), the reader's cleaning of a message and the document it shows one in,
// the opening of the composer, of a saved draft and of Settings, and the changes an assistant may
// make. Each change is made as the app's own action makes it (the undo history's
// entry, the folder counts, the list, the address book), for messages that need not be in the list;
// its entry in the undo history begins with "AI:". A folder made or renamed has no entry, as in the
// folder pane. No function here sends a message, deletes one for good or empties a folder.
// uses: $ api compose state run status plural pushUndo setFlagRows moveRows current rowIsDraft inTurn folderType folderName folderByType subfolders isHidden managed acctOf ofPrimary sameAcct sectionName ruleFolders leafName parentPath checkFolderName renamePaths loadFolders renderFolders saveSettings loadList cleanHtml bodyDoc draftBody inlineImages hideReaderForCompose openSettings imagesLeft hist history showUndo undoOrRedo
// watches: setFlagRows moveRows inTurn startCompose editDraft createFolderIn renameFolderAsk run bodyDoc
{
  const ids = failed => (failed || []).map(f => String(f?.id ?? f));

  // Read or unread, starred or not: as doSetRead and doSetStarred. flag is "read" or "flagged".
  async function setFlag(given, flag, value) {
    const isRead = flag === "read";
    const c = await setFlagRows(given, flag, value);
    status(`AI: ${isRead ? `marked ${plural(c.done.length, "message")} ${value ? "read" : "unread"}` : `${value ? "starred" : "unstarred"} ${plural(c.done.length, "message")}`}`, { ms: c.ms });
    if (c.done.length) pushUndo({ label: `AI: ${c.about(isRead ? "mark" : value ? "star" : "unstar", isRead ? (value ? " read" : " unread") : "")}`,
      count: c.done.length, touches: c.touches, undo: c.undo, redo: c.redo });
    return { changed: c.ok, failed: ids(c.failed) };
  }

  // To a folder: as doMove. A message moved to Trash is in Trash; nothing here goes the way a
  // message is deleted for good. A draft goes to Trash only, as in the app, where it is not
  // archived, moved or marked as spam: with one among the messages nothing is moved.
  async function move(given, dest) {
    const drafts = folderType(dest) === "TRASH" ? [] : current(given).filter(rowIsDraft).map(m => m.id);
    if (drafts.length) throw new Error(`A draft is not moved, archived or marked as spam; to delete one, move it to trash. Nothing was moved. ${drafts.length === 1 ? "The draft" : "The drafts"}: ${drafts.join(", ")}.`);
    const there = current(given).filter(m => m.folder?.id === dest.id).map(m => m.id);
    const c = await moveRows(given, dest);
    if (!c) return { folder: String(dest.id), moved: [], failed: [], already: there };
    const where = folderName(dest).split("/").pop();
    status(`AI: moved ${plural(c.moved, "message")} to ${where}`, { ms: c.ms });
    if (c.moved) pushUndo({ label: `AI: ${c.about("move", ` to ${where}`)}`, reopen: c.reopen, count: c.moved, touches: c.touches, undo: c.undo, redo: c.redo });
    return { folder: String(dest.id), moved: c.ok, failed: ids(c.failed), already: there };
  }

  // A folder made, or given another name: as New folder and Rename in the folder pane, which ask
  // for the name; here it is given. parent: the folder to make it in, or none.
  const named = (full, acct) => state.folders.find(f => f.name.toLowerCase() === full.toLowerCase() && acctOf(f) === acct);
  async function createFolder(name, parent) {
    const where = parent ? parent.name : "", acct = acctOf(parent), why = checkFolderName(name, where, null, acct);
    if (why) throw new Error(why);
    const full = where ? `${where}/${name}` : name;
    await api.createFolder(full, acct);
    await loadFolders(true);
    if (parent) { state.expanded.add(parent.name); saveSettings(); renderFolders(); }
    status(`AI: created folder "${name}"`);
    return named(full, acct) || null;
  }
  async function renameFolder(f, name) {
    if (!managed(f)) throw new Error("Only a folder of the user's own can be renamed.");
    if (name === leafName(f)) return f;
    const why = checkFolderName(name, parentPath(f), f);
    if (why) throw new Error(why);
    const was = leafName(f), to = parentPath(f) ? `${parentPath(f)}/${name}` : name;
    await api.renameFolder(f.id, to);
    renamePaths(f.name, to);
    await loadFolders(true);
    status(`AI: renamed "${was}" to "${name}"`);
    return named(to, acctOf(f)) || null;
  }

  // The composer opens a message by putting away the one that is open, which it saves to Drafts.
  // An assistant's message is never opened over the user's: mcp.js refuses while a message is open
  // that is not the assistant's own to put away (free tells), and since what is loaded first takes
  // time, in which the user may start one, it is asked again just before the opening.
  const STARTED = "A message was started in the mail tab meanwhile, so it was left alone and nothing was opened.";
  // The composer opened as Reply, Reply all, Forward or New opens it (startCompose), for a
  // message that need not be the one in the reader. The quoted original loads none of the
  // sender's remote pictures. A new message names no account to start in (startCompose gives the
  // one whose folder the tab shows), so it goes from the account's own address: what an assistant
  // writes does not depend on what the user has open. Answers whether it opened.
  async function openComposer(mode, id, free) {
    const me = $("account").textContent;
    hideReaderForCompose(true);
    try {
      let opened;
      if (mode === "new") {
        if (!free()) throw new Error(STARTED);
        opened = await compose.open({ mode, myEmail: me });
      } else {
        const body = await api.body(id);
        body.source = body.html;
        body.html = await inlineImages(cleanHtml(body.html, body), body);
        if (!free()) throw new Error(STARTED);
        opened = await compose.open({ mode, message: body.message, body, images: false, myEmail: me });
      }
      hideReaderForCompose(compose.isOpen());
      return !!opened;
    } catch (e) { if (!compose.isOpen()) hideReaderForCompose(false); throw e; }
  }
  // A saved draft opened in the composer as a click on it in Drafts opens it (editDraft), for a
  // draft that need not be in the list: its body as editDraft takes it (draftBody), without the
  // text of a message the draft carries, with its pictures in it and its attachments as files,
  // since each save replaces the draft and they must travel with it again. Where a picture or an
  // attachment cannot be loaded the draft stays closed, and unchanged. A draft that quotes mail
  // loads none of that mail's remote pictures here, where no click of the user's asked for it.
  // Answers whether it opened.
  async function openDraft(id, free) {
    const r = await draftBody(id);
    r.html = await inlineImages(r.html, r, Infinity);
    const missing = imagesLeft(r.html, r);
    if (missing) throw new Error(`Could not load ${plural(missing, "picture")} of the draft, so it was not opened: saving it would leave ${missing === 1 ? "that picture" : "them"} out. The user can open it in the mail tab.`);
    const atts = (r.attachments || []).filter(a => a.disposition !== "inline" && a.partId);
    let files;
    try {
      files = await Promise.all(atts.map(async a => {
        const x = await api.partBytes(id, a);
        return new File([x.bytes], a.filename || x.filename || "attachment", { type: x.type || "application/octet-stream" });
      }));
    } catch (e) { throw new Error(`Could not load the draft's attachments, so it was not opened (it is unchanged): ${e.message}`); }
    if (!free()) throw new Error(STARTED);
    hideReaderForCompose(true);
    try {
      const opened = await compose.open({ mode: "draft", message: r.message, body: r, files, partIds: atts.map(a => a.partId), myEmail: $("account").textContent, images: false });
      hideReaderForCompose(compose.isOpen());
      return !!opened;
    } catch (e) { if (!compose.isOpen()) hideReaderForCompose(false); throw e; }
  }
  // What one command of an assistant's did to a message that is open (the text and files of a
  // message it opened; what it added to one the user is writing, changed in it, attached to it or
  // took off it) is an entry of the undo history like its other changes: Undo takes it back, and
  // Redo makes it again (undo and redo are the composer's, from glue/compose.js). Each entry
  // stands alone, so one can be taken back whatever was done after it. An entry is for the
  // message it was done in, while that is the one being written (alive): once the composer
  // closes, or opens another, it could take nothing back, and leaves the history.
  let additions = 0, standing = [];
  // label: the entry's words in the history; said: the status line's, now that it is done.
  function added({ undo, redo, alive }, label, said) {
    status(said);
    const entry = { label, count: 1, touches: [`w:${++additions}`], undo, redo };
    pushUndo(entry);
    standing.push([entry, alive]);
  }
  // The change made last that still stands, which the bar above the message takes back as the
  // undo history's own list does.
  const lastWritten = () => standing.map(([entry]) => entry).filter(e => e.done && hist.entries.includes(e)).at(-1) || null;
  const takeBack = () => { const entry = lastWritten(); return entry ? run(() => undoOrRedo(entry, "undo")) : null; };
  new MutationObserver(() => {
    const gone = standing.filter(([, alive]) => !alive());
    if (!gone.length) return;
    standing = standing.filter(([, alive]) => alive());
    for (const [entry] of gone) history.remove(hist, entry);
    showUndo();
  }).observe($("compose"), { attributes: true, attributeFilter: ["class"] });
  // A draft was saved: the folder pane counts it, and a list of Drafts shows it.
  function draftsChanged() {
    loadFolders(true).catch(() => {});
    if (state.view.kind === "folder" && folderType(state.byId.get(state.view.folderId)) === "DRAFT") loadList("refresh");
  }

  import("./mcp.js").then(m => m.init({
    ready: () => state.signedIn, account: () => $("account").textContent,
    folders: () => state.folders, folderType, folderName, folderByType, subfolders, isHidden, cleanHtml, bodyDoc,
    // A mailbox the user added to the account (a linked account) has folders of its own, among
    // them an Inbox, a Draft, a Trash: the name its section of the folder pane has, for a folder
    // of one ("" for the account's own); whether two folders are of one mailbox (none given: the
    // account's own); the folder a message's row is in; and the folders the rules are given.
    mailboxOf: f => f && !ofPrimary(f) ? sectionName(acctOf(f)) : "", sameBox: sameAcct, folderOfRow: m => state.byId.get(m?.folder?.id) || null, ruleFolders,
    setFlag: (rows, flag, value) => inTurn(() => setFlag(rows, flag, value)),
    move: (rows, dest) => inTurn(() => move(rows, dest)),
    createFolder: (name, parent) => inTurn(() => createFolder(name, parent)),
    renameFolder: (f, name) => inTurn(() => renameFolder(f, name)),
    openComposer, openDraft, added, canTakeBack: () => !!lastWritten(), takeBack, draftsChanged, openSettings: () => openSettings(true),
    // a change an assistant made to the rules, or a run of them it asked for: the undo history's entry, marked AI
    ruled: entry => { pushUndo({ ...entry, label: `AI: ${entry.label}` }); status(`AI: ${entry.label}`); },
  })).catch(e => console.error("AI access could not start:", e));
}
