// Builds Baltazar Mail with AI access: each edition as the app's own repository builds it (the
// folder beside this one, or BALTAZAR_MAIL_REPO), with this repository's files laid over the
// result, into dist/ here. The app's repository is read and never written: its own build is asked
// for a copy in out/ here, and the overlay is made on that copy.
//
// The overlay is four things. The files of ext/ are added. The folder server/ is added whole, so
// that a build holds the assistant's server too and all that AI access needs is in the one folder;
// the manifest names nothing in it, so the browser loads nothing from it. Each file of glue/ is
// appended to the app's file of the same name: appended to a module, the glue stands inside it and
// uses the module's own functions by name, and the build imports into it what it uses of the app's
// other modules, which is how AI access reaches the folder pane, the undo history, the composer
// and Rules without the app's source knowing of it. And the manifest lets the pages reach the one
// address on this computer where the assistant's server listens.
//
// A piece of glue says in its first lines which names of the app it uses ("uses:") and which of
// its functions it follows closely enough that a change to one should be looked at ("watches:"):
// names of the app's file it is appended to, and for the mail tab's entry (mail.js) also of the
// app's other modules. A name that is gone, or that two modules have with nothing to say which is
// meant, stops the build. A watched function that has changed since its text was last recorded
// (glue/watched.json, by the app's file that holds it) is reported, and the build goes on; when the
// glue has been compared with it, --reviewed records the new text.
//
// VERSION here is the app's version this repository goes with, and after a dash the number of a
// release of this side alone (0.23.0, then 0.23.0-2). A build beside another version of the app
// says so; --release, which the Release workflow builds with, refuses it, as it refuses a watched
// function that has changed.
//
// node tools/build.js [yahoo|gmail] [--reviewed] [--release]
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { spawnSync } = require("child_process");

const ROOT = path.join(__dirname, "..");
const APP = path.resolve(process.env.BALTAZAR_MAIL_REPO || path.join(ROOT, "..", "baltazar-mail"));
if (!fs.existsSync(path.join(APP, "tools", "build.js"))) throw new Error(`Baltazar Mail's repository was not found at ${APP}. Put it beside this one, or name it in BALTAZAR_MAIL_REPO.`);
const app = require(path.join(APP, "tools", "build.js"));
const appBuild = app.build;      // the app's own build, whatever is put in its place later (tools/harness.js)
const ADDED = path.join(ROOT, "ext"), SERVER = path.join(ROOT, "server"), GLUE = path.join(ROOT, "glue"), WATCHED = path.join(GLUE, "watched.json");
const PORT = 18417, SOURCE = `http://127.0.0.1:${PORT}`;
const MARK = "---------- AI access ----------";
const version = () => fs.readFileSync(path.join(ROOT, "VERSION"), "utf8").trim();
const appVersion = () => fs.readFileSync(path.join(APP, "VERSION"), "utf8").trim();
const madeFor = () => version().replace(/-\d+$/, "");
const glued = () => fs.readdirSync(GLUE).filter(n => n !== path.basename(WATCHED)).sort();
// The mail tab's entry module, which no other module of the app imports: its glue may use the
// app's other modules, whose names the build imports into it, which makes no new cycle of imports.
// The glue of any other file uses only what that file declares or imports.
const ENTRY = "mail.js";

// ---------- what the glue says of the app's file ----------
const listed = (glue, word) => (glue.match(new RegExp(`^(?://|/\\*) ${word}: (.*?)(?: \\*/)?$`, "m"))?.[1] || "").split(/[\s,]+/).filter(Boolean);
// A module's code without its comments, which the readers below read, so that words in a comment
// are not taken for names; kept by the text, since a module is read once for each name looked for.
const stripped = new Map();
const bare = code => { if (!stripped.has(code)) stripped.set(code, app.withoutComments(code, "js")); return stripped.get(code); };
// The import declarations of a module, one written over several lines included: { name: the
// local name, spec: the import of it alone ("* as api", "{ noBidi as plain }"), from: the module }.
function imports(code) {
  const out = [];
  for (const m of bare(code).matchAll(/^import\s+([^;"']*?)\s+from\s+(["'][^"']+["'])/gm)) {
    const clause = m[1].trim(), from = m[2];
    const star = clause.match(/\*\s+as\s+([\w$]+)/), def = clause.match(/^([\w$]+)\s*(?:,|$)/), named = clause.match(/\{([^}]*)\}/);
    if (star) out.push({ name: star[1], spec: `* as ${star[1]}`, from });
    if (def) out.push({ name: def[1], spec: def[1], from });
    for (const part of named ? named[1].split(",").map(x => x.trim()).filter(Boolean) : []) {
      const [orig, local = orig] = part.split(/\s+as\s+/);
      out.push({ name: local, spec: `{ ${part} }`, from });
    }
  }
  return out;
}
// Whether the file declares the name at its top level, or imports it.
function declares(code, name) {
  const alone = `(?<![\\w$])${name.replace(/[$]/g, "\\$&")}(?![\\w$])`;
  if (new RegExp(`^(?:export\\s+)?(?:(?:async\\s+)?function\\*?|class)\\s+${alone}`, "m").test(bare(code))) return true;
  if (imports(code).some(i => i.name === name)) return true;
  for (const m of bare(code).matchAll(/^(?:export\s+)?(?:const|let|var)\s+([^\n]*)/gm)) if (declared(m[1]).includes(name)) return true;
  return false;
}
// Whether the file exports the name: one it declares at its top level, or one in an export list
// (export { a, b as c }).
function exports(code, name) {
  const alone = `(?<![\\w$])${name.replace(/[$]/g, "\\$&")}(?![\\w$])`;
  if (new RegExp(`^export\\s+(?:(?:async\\s+)?function\\*?|class)\\s+${alone}`, "m").test(bare(code))) return true;
  for (const m of bare(code).matchAll(/^export\s+(?:const|let|var)\s+([^\n]*)/gm)) if (declared(m[1]).includes(name)) return true;
  for (const m of bare(code).matchAll(/^export\s*\{([^}]*)\}/gm)) if (m[1].split(",").some(part => part.trim().split(/\s+as\s+/).pop() === name)) return true;
  return false;
}
// The import line that gives a piece of glue appended to the module file (in the folder dir) the
// name it uses of another of the app's modules. Two modules may each have a thing of that name
// (isHidden: a folder's in one, a contact's in another), or a module may import a third under it,
// so the one meant is the one the app's own modules import by that name: the module that exports
// it and is imported for it; else, where no module exports it, the import the app makes of it (a
// module outside the folder, or a module whole: * as history); else the one module that exports it,
// for a name no module imports. Null when no module has the name; an error when it stays unclear.
function importFor(dir, file, name) {
  const others = fs.readdirSync(dir).filter(f => f.endsWith(".js") && f !== file).sort().map(f => [f, fs.readFileSync(path.join(dir, f), "utf8")]);
  const imported = [...new Set(others.flatMap(([, code]) => imports(code).filter(x => x.name === name).map(x => `import ${x.spec} from ${x.from};`)))];
  const exporters = others.filter(([, code]) => exports(code, name)).map(([f]) => `import { ${name} } from "./${f}";`);
  const meant = exporters.filter(line => imported.includes(line));
  if (meant.length === 1) return meant[0];
  if (!exporters.length && imported.length === 1) return imported[0];
  if (exporters.length === 1 && !imported.length) return exporters[0];
  if (!exporters.length && !imported.length) return null;
  throw new Error(`which ${name} the glue means is not clear: the app's modules import ${imported.join(" ") || "none"}, and ${exporters.length} export it`);
}
// The names a const, let or var declares, from the line it begins on: the one after the word,
// and the one after each comma that is inside no bracket and no string.
function declared(line) {
  const out = [];
  for (let i = 0, depth = 0, next = true; i < line.length; i++) {
    const c = line[i];
    if (c === '"' || c === "'" || c === "`") { for (i++; i < line.length && line[i] !== c; i++) if (line[i] === "\\") i++; next = false; }
    else if ("([{".includes(c)) { depth++; next = false; }
    else if (")]}".includes(c)) depth--;
    else if (c === "," && depth === 0) next = true;
    else if (next && depth === 0 && /[A-Za-z_$]/.test(c)) { const id = line.slice(i).match(/^[\w$]+/)[0]; out.push(id); i += id.length - 1; next = false; }
    else if (!/\s/.test(c)) next = false;
  }
  return out;
}
// The text of a function declared at the top level, to its closing brace in the first column, or
// to the end of its line when it is written on one. Whether the module exports it is no part of it.
function functionText(code, name) {
  const at = code.search(new RegExp(`^(?:export\\s+)?(?:async\\s+)?function\\s+${name}\\(`, "m"));
  if (at < 0) return null;
  const eol = code.indexOf("\n", at), first = code.slice(at, eol < 0 ? code.length : eol).replace(/\r$/, "");
  const count = c => bare(first).split(c).length - 1;
  const end = count("{") && count("{") === count("}") ? at + first.length : code.indexOf("\n}", at) + 2;
  return end < at + 2 ? null : code.slice(at, end).replace(/\r\n/g, "\n").replace(/^export\s+/, "");
}
const digest = text => crypto.createHash("sha256").update(text).digest("hex");
const recorded = () => { try { return JSON.parse(fs.readFileSync(WATCHED, "utf8")); } catch { return {}; } };

// What the glue watches in the app's files, as they are now, by the app's file that holds each
// function: { "actions.js": { moveRows: digest } }. A function is looked for in the file the glue
// is appended to, and for the entry's glue then in the one other module of the app that has it.
function watchedNow() {
  const out = {}, EXT = path.join(APP, "ext");
  const read = f => fs.readFileSync(path.join(EXT, f), "utf8");
  for (const name of glued()) {
    const names = listed(fs.readFileSync(path.join(GLUE, name), "utf8"), "watches");
    const others = name === ENTRY ? fs.readdirSync(EXT).filter(f => f.endsWith(".js") && f !== name).sort() : [];
    for (const fn of names) {
      const holders = functionText(read(name), fn) != null ? [name] : others.filter(f => functionText(read(f), fn) != null);
      if (holders.length > 1) throw new Error(`glue/${name} watches ${fn}, which ${holders.join(", ")} each have`);
      if (!holders.length) throw new Error(`glue/${name} watches ${fn}, which ${name === ENTRY ? "no module of the app has" : `the app's ${name} no longer has`}`);
      (out[holders[0]] ||= {})[fn] = digest(functionText(read(holders[0]), fn));
    }
  }
  return out;
}
// The watched functions whose text is not the one recorded: ["actions.js: moveRows"].
function changed() {
  const now = watchedNow(), was = recorded();
  return Object.entries(now).flatMap(([file, fns]) => Object.keys(fns).filter(fn => was[file]?.[fn] !== fns[fn]).map(fn => `${file}: ${fn}`));
}

// ---------- the overlay ----------
// The length of the comment a piece of glue begins with: its // lines and /* */ blocks.
function opening(glue) {
  for (let at = 0; ;) {
    const end = glue.startsWith("//", at) ? at : glue.startsWith("/*", at) ? glue.indexOf("*/", at) : -1;
    if (end < 0) return at;
    const eol = glue.indexOf("\n", end);
    at = eol < 0 ? glue.length : eol + 1;
  }
}
// Whether an import line the build writes names a module of the folder dir that has what it
// imports: a file there, and for a name in braces, one the file exports. An import of a module
// outside the folder is the app's own, and stands.
function importable(dir, line) {
  const m = line.match(/^import (?:\{ ([\w$]+)(?: as [\w$]+)? \}|\* as [\w$]+) from "\.\/([^"]+)";$/);
  if (!m) return !/from "\.\//.test(line);
  const file = path.join(dir, m[2]);
  return fs.existsSync(file) && (!m[1] || exports(fs.readFileSync(file, "utf8"), m[1]));
}
// dir: a folder holding the app's own build of the edition, which becomes the build with AI access.
function overlay(edition, dir) {
  for (const name of fs.readdirSync(ADDED)) {
    if (fs.existsSync(path.join(APP, "ext", name)) || fs.existsSync(path.join(APP, edition, name))) throw new Error(`the app has a file named ${name} of its own`);
    fs.copyFileSync(path.join(ADDED, name), path.join(dir, name));
  }
  // the assistant's server, in a folder of its own, as it is in this repository
  const served = path.basename(SERVER);
  if (fs.existsSync(path.join(APP, "ext", served)) || fs.existsSync(path.join(APP, edition, served))) throw new Error(`the app has a ${served} of its own`);
  fs.cpSync(SERVER, path.join(dir, served), { recursive: true });
  for (const name of glued()) {
    const file = path.join(dir, name);
    if (!fs.existsSync(file)) throw new Error(`glue/${name} has no file of the app to go with`);
    const text = fs.readFileSync(file, "utf8");
    let glue = fs.readFileSync(path.join(GLUE, name), "utf8").replace(/\r\n/g, "\n");
    if (text.includes(MARK)) throw new Error(`${name} of the app's build has the glue in it already`);
    // what the entry's glue uses of the app's other modules is imported, after its opening comment
    const outside = listed(glue, "uses").filter(n => !declares(text, n));
    if (outside.length && name !== ENTRY) throw new Error(`glue/${name} uses ${outside.join(", ")}, which the app's ${name} does not declare`);
    const elsewhere = outside.map(n => [n, importFor(dir, name, n)]);
    const gone = elsewhere.filter(([, line]) => !line).map(([n]) => n);
    if (gone.length) throw new Error(`glue/${name} uses ${gone.join(", ")}, which no module of the app declares`);
    for (const [n, line] of elsewhere) if (!importable(dir, line)) throw new Error(`glue/${name} uses ${n}, and ${line} names what the app does not have`);
    if (elsewhere.length) { const at = opening(glue); glue = glue.slice(0, at) + elsewhere.map(([, line]) => line).join("\n") + "\n" + glue.slice(at); }
    // the glue takes the line endings of the file it joins
    const eol = text.includes("\r\n") ? "\r\n" : "\n";
    fs.writeFileSync(file, text.replace(/\s*$/, "") + eol + eol + glue.replace(/\n/g, eol));
    if (name.endsWith(".js")) {
      const r = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
      if (r.status !== 0) throw new Error(`${name} with its glue is not a module that parses:\n${r.stderr}`);
    }
  }
  const at = path.join(dir, "manifest.json"), manifest = JSON.parse(fs.readFileSync(at, "utf8"));
  const csp = manifest.content_security_policy, pages = csp.extension_pages.replace(/(^|;\s*)(connect-src [^;]*)/, `$1$2 ${SOURCE}`);
  if (pages === csp.extension_pages) throw new Error(`the ${edition} manifest has no connect-src to add the assistant's server to`);
  manifest.content_security_policy = { ...csp, extension_pages: pages };
  // what the browser's list of extensions shows for the version, so the two builds tell apart;
  // the version itself is the app's
  manifest.version_name = madeFor() === manifest.version ? `${version()} with AI access` : `${manifest.version} with AI access (made for ${madeFor()})`;
  fs.writeFileSync(at, JSON.stringify(manifest, null, 2) + "\n");
  return dir;
}

// The app's build in base, with the overlay, brought to out. It is put together beside its target
// and brought over file by file, as the app's own build does: a file that has not changed is not
// written, so a browser that has the folder loaded, or another suite running from it, never sees
// it half built.
function laidOver(edition, base, out) {
  const stage = `${out}.${process.pid}.tmp`;
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.rmSync(stage, { recursive: true, force: true });
  try {
    fs.cpSync(base, stage, { recursive: true });
    overlay(edition, stage);
    app.sync(stage, out);
  } finally { fs.rmSync(stage, { recursive: true, force: true }); }
  return out;
}
const folderOf = edition => { const f = app.EDITIONS[edition]?.folder; if (!f) throw new Error(`unknown edition ${edition}`); return f; };

// The edition for a browser to load: dist/<folder> here.
function build(edition) {
  const folder = folderOf(edition);
  return laidOver(edition, appBuild(edition, { to: path.join(ROOT, "out", "base", folder) }), path.join(ROOT, "dist", folder));
}

// The edition as the test suites load it: built the same on every machine (no local.json), in
// out/test here. plain: the app's own build alone, to compare with.
function buildForTest(edition, { plain = false } = {}) {
  const folder = folderOf(edition), base = appBuild(edition, { local: {}, to: path.join(ROOT, "out", plain ? "plain" : "test-base", folder) });
  return plain ? base : laidOver(edition, base, path.join(ROOT, "out", "test", folder));
}

if (require.main === module) {
  const named = process.argv.slice(2).filter(a => !a.startsWith("--")), release = process.argv.includes("--release");
  const apart = madeFor() === appVersion() ? "" : `This repository is at ${version()}, made for Baltazar Mail ${madeFor()}; the app beside it is at ${appVersion()}.`;
  if (release && apart) throw new Error(apart);
  if (release && changed().length) throw new Error(`changed in the app since the glue was last compared with it: ${changed().join(", ")}`);
  if (process.argv.includes("--reviewed")) { fs.writeFileSync(WATCHED, (JSON.stringify(watchedNow(), null, 2) + "\n").replace(/\n/g, "\r\n")); console.log("recorded the watched functions as they are now"); }
  for (const edition of named.length ? named : Object.keys(app.EDITIONS)) {
    const out = build(edition);
    console.log(`built ${path.relative(ROOT, out)} (${JSON.parse(fs.readFileSync(path.join(out, "manifest.json"), "utf8")).version_name})`);
  }
  const differs = changed();
  if (differs.length) console.log(`\nCHANGED IN THE APP since the glue was last compared with it: ${differs.join(", ")}.\nCompare each with the glue that follows it (glue/), run node tools/check.js, then: node tools/build.js --reviewed`);
  if (apart) console.log(`\n${apart} Once the checks pass against it (node tools/check.js --app), set VERSION here to match.`);
}

module.exports = { build, buildForTest, overlay, changed, glued, listed, declares, imports, exports, importFor, importable, opening, functionText, version, appVersion, madeFor, app, APP, ROOT, PORT, SOURCE, MARK };
