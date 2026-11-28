// ---------- AI access ----------
// Appended to the app's ruleview.js by this repository's build: it stands inside that module. A
// rule an assistant made or changed says so: a mark on its row, and a line above its sentence in
// its editor, so that the user reads it before relying on it.
// uses: rowHtml cardHtml esc
// watches: rowHtml cardHtml
{
  const row = rowHtml, card = cardHtml;
  const said = r => r.by === "ai" ? "Made by the assistant" : r.changedBy === "ai" ? "Changed by the assistant" : "";
  rowHtml = (x, i) => {
    const s = said(x.rule), html = row(x, i);
    return s ? html.replace('<span class="rn">', `<span class="rn"><span class="ru-ai" title="${esc(s)}">AI</span>`).replace(' aria-label="', ` aria-label="${esc(s)}: `) : html;
  };
  cardHtml = x => {
    const s = said(x.rule), html = card(x);
    return s ? html.replace('<div class="ru-sentence">', `<div class="ru-by">${esc(s)}: read what it does before you rely on it.</div><div class="ru-sentence">`) : html;
  };
}
