# Round 1.64.0 - what the other Windows cleaners have, and what Ezuryseth was missing

Checked 22 December 2026. Goal: pick one real feature for a local, reversible
Windows 10/11 maintenance app that needs no account and no network call.

## Compared tools

| Tool | Price | Strength | Gap it leaves for Ezuryseth |
| --- | --- | --- | --- |
| [Microsoft PC Manager](https://pcmanager.microsoft.com/en-us/termsofservice) | Free | Health checkup, deep cleanup of junk and caches, one-click memory boost, startup control | No reversible pass, no restore snapshot, no pass history |
| [BleachBit](https://www.bleachbit.org/features) | Free, GPLv3 | Preview before delete, cookies, shredding, CleanerML, CLI | No undo, no system score, no update feed |
| [CCleaner](https://www.ccleaner.com/ccleaner/download) | Free tier; Pro about $44.95/year ([goodlisticle](https://goodlisticle.com/blog/ccleaner-alternatives), Dec 2026) | Custom Clean, scheduled cleaning, driver and software updates | Offers and accounts; cleanup is not shown as a reversible receipt |
| [Wise Disk Cleaner](https://www.wisecleaner.com/wise-disk-cleaner.html) | Free | Scheduled AutoClean, drive optimization | Windows only cleaning, little read-only system context |
| [PrivaZer](https://privazer.com/) | Free | Deep trace inspection and overwriting | Busy interface, slow scans, destructive defaults |
| [Glary Utilities](https://www.glarysoft.com/glary-utilities/) | Free tier; Pro about $39.95/year for 3 PCs ([goodlisticle](https://goodlisticle.com/blog/ccleaner-alternatives)) | Large toolbox | Many modules, automation tied to Pro |
| [O&O ShutUp10++](https://www.oo-software.com/en/shutup10) | Free; Premium adds auto re-apply and profiles | Hundreds of privacy switches, undo, restore point before changes | Privacy only, no disk or memory care |
| [privacy.sexy](https://privacy.sexy/) | Free, AGPL-3.0 | Open scripts with revert for Windows, macOS, Linux | Web generator, not an ongoing care tool |
| Windows Storage Sense / Disk Cleanup | Included | Recycle Bin and temp policies, Storage Sense | No preview of the bin size before clearing, no history |

The shared gap in the free tools: none of the read-only dashboards shows how
much the **Recycle Bin** is holding, what the largest item is, and how much
would be freed before the user commits. Windows Storage Sense and Disk Cleanup
clear the bin, but they do not show the size first, and CCleaner puts it behind
its own confirmation flow without a plain "this cannot be undone" line.
Recycle Bin cleaning is also one of the documented Windows cleaner targets
([rivalivo](https://rivalivo.com/blog/windows-disk-cleanup-tools), Dec 2026),
so users expect it.

## Chosen feature: Recycle Bin card in Storage headroom

- Read-only `check recycle bin`: counts items and bytes through the shell
  namespace (`Shell.Application.NameSpace(10)`), which matches what Explorer
  shows, and names the largest item.
- Two-step empty: the first click on `empty recycle bin` only explains the
  action (`this permanently deletes N items (X) from the Recycle Bin. it cannot
  be undone.`) and turns the button into `confirm: delete N items`; `cancel`
  backs out. The second click runs `Clear-RecycleBin -Force -Confirm:$false`
  and the toast reports the space freed (`Recycle Bin emptied · 340 MB freed`).
- An empty bin returns a plain line (`the Recycle Bin is empty.`) and never
  calls the clear script; a failed read says so and offers another try.
- Measurement goes through `src/recycle-bin.js` with an injected runner, so the
  unit tests never touch the real bin. The main process measures before
  clearing so `Clear-RecycleBin`'s path error on an empty bin is not surfaced.

## Not done

- No per-file restore from the Recycle Bin and no automatic scheduled empty.
- Shredding and deep trace cleaning (BleachBit, PrivaZer) stay out of scope:
  Ezuryseth's promise is a reversible pass plus explicit confirmed actions.
