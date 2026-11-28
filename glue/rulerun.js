// ---------- AI access ----------
// Appended to the app's rulerun.js by this repository's build: it stands inside that module and
// adds nothing to it. An assistant's run of the rules (run_rules in ext/mcp.js) leaves out what
// they would forward or answer through runNow's sending option, which apply and mailOut honour;
// a change to any of them is reported by the build, to be checked against mcp.js before it is
// recorded.
// uses: runNow
// watches: runNow apply mailOut
