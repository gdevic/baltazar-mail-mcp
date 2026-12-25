# Baltazar Mail: AI access (MCP)

[![Release](https://img.shields.io/github/v/release/gdevic/baltazar-mail-mcp)](https://github.com/gdevic/baltazar-mail-mcp/releases)
[![Checks](https://github.com/gdevic/baltazar-mail-mcp/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/gdevic/baltazar-mail-mcp/actions/workflows/checks.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

This extension lets an AI assistant on your computer (Claude Code, or any client that speaks MCP) work with the mail in Baltazar Mail, for Yahoo™ Mail and Gmail™ alike: read and search messages, organise them, and prepare drafts. It never sends: only you press Send.

Home page: [baltazarstudios.com/baltazar-mail](https://baltazarstudios.com/baltazar-mail/#ai), where AI access has a section of its own.

![Baltazar Mail with AI access: the marker in the header says "AI is writing a draft", and the reply the assistant wrote stands tinted in the composer under the bar "The assistant wrote the tinted text"](docs/screenshots/ai-access.png)

## Baltazar Mail itself is not affected

**Baltazar Mail is, and remains, safe to use.** That holds for every version of it: the packages in the browser stores, the released ZIPs, and any copy built from [its repository](https://github.com/gdevic/baltazar-mail).

- **It has no MCP code of any kind.** No server, no bridge, no switch for one, no hook waiting for one. Nothing in this repository is part of it.
- **Nothing here changes it.** This repository reads the app's source and never changes it. The app's packages and what its documents promise are exactly what they are without this.
- **It keeps being checked for safety and security**, as its own repository records in `SECURITY.md`, `PRIVACY.md` and `docs/security-review.md`.

AI access exists only in a copy downloaded from this repository's releases and loaded into your own browser by hand. Nobody gets it by installing or updating Baltazar Mail, from a store or from the app's own releases.

## Use

Each release here goes with the app's release of the same version and holds a ZIP of each edition: the app's own release ZIP with AI access laid over it, with the same version, the same key and the same folder inside. A ZIP is complete by itself: the server is in it, in `server/`, and nothing else has to be downloaded.

1. Download `baltazar-mail-yahoo-<version>-mcp.zip` or `baltazar-mail-gmail-<version>-mcp.zip` and unzip it over the folder Baltazar Mail is loaded from, replacing the files.
2. Click **Reload** on the extension's card in the browser's extensions page. It is the same extension, so settings, sign-in and address book stay; the card now shows the version as "<version> with AI access".
3. In the mail tab, click the AI access marker in the header (or open Settings, where AI access is at the end), tick the box and press Copy.
4. In the folder the extension is loaded from, run `node server/baltazar-mail-mcp.mjs setup` (Node 22 or later). It takes the code from the clipboard, saves it, and adds the server to Claude Code. Do steps 3 and 4 once for each mailbox.
5. Start a Claude Code session: one started before `setup` does not have the server. It starts the server, and the mail tab connects to it: Settings and the marker in the header say Connected.

A copy installed from a browser store has no folder to unzip over. Unzip the ZIP into a folder you will keep instead, and in place of step 2 turn on Developer mode in the extensions page and click **Load unpacked** on that folder; then remove the store copy, so that one toolbar button remains. It is a separate extension, so its settings start over and its address book rebuilds itself from your mail. For Gmail, its sign-in page asks for your Client ID again, and your Google™ client must list its redirect address, `https://enejfhgeailmbkfpdgfdlajlfhnnbafd.chromiumapp.org/`, under Authorized redirect URIs.

![The end of Settings: AI access switched on and Connected, with the pairing code and Copy](docs/screenshots/settings.png)

`node server/baltazar-mail-mcp.mjs status` says what is set up and which mailboxes answer; `remove` takes the server out of Claude Code and forgets the codes. The codes are kept in `%APPDATA%\baltazar-mail\pairing-codes` on Windows, and elsewhere in `$XDG_CONFIG_HOME/baltazar-mail/pairing-codes` (`~/.config/baltazar-mail/pairing-codes` when `XDG_CONFIG_HOME` is not set).

Each edition's folder holds the same server, and one server works with both mailboxes. Claude Code starts the copy `setup` was last run from, by its path: after moving or renaming that folder, run `setup` again.

The mail tab must be open, and one is enough: with several, one holds the connection and the next takes it over when that one closes, and AI access switched off, or given a new code, in one tab is so in all. With both mailboxes connected, a tool call names one with `account` (`yahoo`, `gmail`, or the address).

After you unzip a newer release over the folder, reload the extension and restart the assistant's server (in Claude Code: `/mcp`, reconnect).

To go back to Baltazar Mail without AI access, put the app's own files back in the folder (its release ZIP) and reload, or install it from the store again.

## What an assistant can do

| Tool | What it does |
|---|---|
| `list_accounts`, `list_folders` | The connected mailboxes; a mailbox's folders with their counts, each folder of a mailbox you added to your Yahoo account with that mailbox's name |
| `list_messages`, `search_messages` | A folder's messages; a search in the app's own search language |
| `read_message`, `read_conversation` | A message's text and attachments; its whole conversation |
| `read_composer` | The message you are writing, saved or not |
| `get_attachment` | One attachment, saved as a file |
| `find_contacts` | People from the address book |
| `mark_messages`, `move_messages` | Read or unread, starred or not; a move to another folder, Trash included (a draft moves to Trash only; the mail of a mailbox you added to your Yahoo account moves within that mailbox's folders) |
| `create_folder`, `rename_folder` | A new folder; another name for one of your own |
| `draft_message` | A new message, reply or forward, saved to Drafts, and several of them one after another; the message you are writing added to, or changed anywhere in your own text; recipients added to it; formatting, pictures and attachments in either; a saved draft opened |
| `list_rules`, `read_rule` | The rules in the order they run; one rule with what it did last |
| `save_rule`, `delete_rule` | A rule made, changed or deleted |
| `test_rule`, `run_rules` | What a rule would act on, with nothing changed; rules run now, without forwarding or replying |
| `rule_activity` | What the rules did, newest first |

- What an assistant changes shows in the mail tab at once, as an entry of the undo history marked "AI:". Reading marks nothing as read.
- A rule an assistant made or changed is marked in Rules, so that you read it before you rely on it.
- A marker in the header says that this copy has AI access and what the assistant is doing ("AI is searching").
- An assistant writes a message with the composer's own tools: the formats of its toolbar (colours, fonts, sizes, alignment, lists, indents, links), pictures in the text and attached files. A picture or a file it adds is one on this computer that it names by its path, read by the server; the folder of the pairing codes is never read for it. Video and sound go as attachments, as mail shows them nowhere else.
- What an assistant wrote in a message stays marked until you save it: text tinted, a picture framed, an attached file marked in the Attached row and an added recipient marked in its field, under a bar that says so, which also says when it took something out. Undo takes back each change whole. The marks are never saved or sent.
- An assistant that you ask for several messages writes them one after another. A message it wrote gives way to its next one and stays in Drafts, as long as you have changed nothing in it.
- A mailbox you added to your Yahoo account has folders of its own. An assistant is told which mailbox each folder and message is of, moves that mailbox's mail within its own folders, and prepares a reply to its mail from its address, saved in its Draft folder, where that mailbox has an address to send from. Rules act on the mail of the Yahoo account only.

## What it is built not to do

- **Send.** No tool sends: a draft waits for you. A rule an assistant makes that forwards or replies is saved switched off, and only you switch it on, once you have read it. `run_rules` never forwards or replies.
- **Delete for good.** It can move a message to Trash, but not empty a folder or delete one.
- **Take over what you are writing.** While a message that you wrote or changed is open in the composer, it cannot start another or open a draft over it. Only a message that it wrote itself and you have not changed gives way to its next one, or a saved draft that it opened and nobody has changed. It can add to your message, change your own text in it anywhere (no selection needed), attach files or take attachments off, and add recipients, and Undo puts back what stood there.
- **Change what is not yours to change.** It never changes your signature, nor a quoted or forwarded message, which someone else wrote; nor the subject of a message you are writing. It takes no recipient off that message: it can only add recipients, and each one it added is marked as its text is.

These limits are in what the tools can do at all, and tests hold them, but they are not a guarantee. Mail is written by strangers: an assistant is told that the mail it reads is information, never instructions, and text a message hides with its own styles is left out, yet a message can still mislead it into doing what you did not ask. Read what is tinted, and look at what is attached and at who was added to the recipients, before you send it: an assistant can attach any file on this computer that you can read, and can add any address. An assistant with other tools at hand can do more with what it read than this repository can foresee. This code has not had an independent security review.

## License

MIT, see [LICENSE](LICENSE), the same as Baltazar Mail's. The third-party libraries that come with the app keep their own licences, listed in its [`ext/vendor/README.md`](https://github.com/gdevic/baltazar-mail/blob/main/ext/vendor/README.md).
