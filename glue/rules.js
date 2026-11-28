// ---------- AI access ----------
// Appended to the app's rules.js by this repository's build (tools/build.js): it stands inside that
// module. A rule an assistant made or changed carries a mark of it (by, changedBy: "ai"), which the
// app's own check of a rule (normalize) would drop as a key it does not know; it is kept here, so
// the Rules view can show it (glue/ruleview.js) and a file the rules are exported to keeps it.
// uses: normalize
// watches: normalize
{
  const check = normalize;
  normalize = (raw, given) => {
    const out = check(raw, given);
    for (const k of ["by", "changedBy"]) if (raw?.[k] === "ai") out.rule[k] = "ai";
    return out;
  };
}
