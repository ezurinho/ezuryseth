# Round 1.71.0 - logon tasks references

Checked 23 December 2026. Goal: find the next real gap after the system space
block, and add it without adding risk.

## What was read

| Source | What it says | What was taken |
| --- | --- | --- |
| [Reddit r/WindowsHelp - Startup Apps not showing in Task Manager](https://www.reddit.com/r/WindowsHelp/comments/1q0tm79/startup_apps_not_showing_in_task_manager/) | Users cannot find every startup entry in Task Manager. Some programs start from Task Scheduler, not from the Run keys or the Startup folder. | A read-only list of scheduled tasks that run at logon or boot, next to the boot times card. |
| [Reddit r/Windows11 - Disabled all non-MS services + scheduled tasks with Autoruns](https://www.reddit.com/r/Windows11/comments/1k32m0o/disabled_all_nonms_services_scheduled_tasks_with/) | Autoruns shows scheduled tasks as a startup source. People review the non-Microsoft tasks first and leave the Windows tasks alone. | Only non-Microsoft tasks are listed; built-in tasks are counted and left out. |
| [Reddit r/WindowsHelp - Slow Startup Applications After Installing Windows 11 Update](https://www.reddit.com/r/WindowsHelp/comments/1o6ekpe/slow_startup_applications_after_installing/) | Slow logins after an update send people looking for what starts with Windows. | The card sits in the startup budget section, so boot times, startup apps and logon tasks are in one place. |
| [Reddit r/WindowsHelp - PC slow at startup after Windows 11 upgrade](https://www.reddit.com/r/WindowsHelp/comments/1jgoykj/pc_slow_at_startup_after_windows_11_upgrade/) | The same question after an upgrade: what runs at logon and how to see it. | A plain summary and a copy button so the list can be shared or checked later. |
| [Microsoft Learn - Autoruns](https://learn.microsoft.com/en-us/sysinternals/downloads/autoruns) | The classic hidden startup tool lists Run keys, Startup folders, scheduled tasks, services and drivers. | The gap is the scheduled task list; Ezuryseth already shows Run keys, Startup folders and services. |
| [Microsoft Learn - Task Scheduler schema](https://learn.microsoft.com/en-us/windows/win32/taskschd/task-scheduler-schema) | Task files are XML with `RegistrationInfo` (URI), `Triggers`, `Settings` and `Actions`. | The parser reads the URI, the triggers, the settings and the first command. |
| [Microsoft Learn - BootTrigger element](https://learn.microsoft.com/en-us/windows/win32/taskschd/taskschedulerschema-boottrigger-triggergroup-element) | A `BootTrigger` starts the task when Windows starts. A `LogonTrigger` starts it when a user logs on. Triggers can be disabled one by one. | Only enabled `LogonTrigger` and `BootTrigger` blocks count; a task with a disabled trigger is left out. |
| [Microsoft Learn - TaskSettings.Enabled](https://learn.microsoft.com/en-us/windows/win32/taskschd/tasksettings-enabled) | `Enabled` false turns the task off. | Disabled tasks are listed as `disabled` and sorted after the enabled ones. |
| [Microsoft Learn - TaskSettings.Hidden](https://learn.microsoft.com/en-us/windows/win32/taskschd/tasksettings-hidden) | `Hidden` true hides the task from the Task Scheduler list. | Hidden enabled tasks are marked `hidden` in amber and counted in the summary. |

## What changed

- New `src/logon-tasks.js`: reads the task files in `Windows\System32\Tasks`
  with a time budget, a depth limit of 6 and a file cap. It decodes UTF-16 LE,
  UTF-16 BE and UTF-8 task files, reads the URI, the logon and boot triggers,
  the enabled and hidden settings and the first command, leaves out
  `\Microsoft\` tasks (counted in the detail line), and returns the rows
  sorted enabled first. Summary like `5 logon tasks · 4 enabled · 1 disabled ·
  1 hidden.` and a plain copy text.
- New IPC `system:logon-tasks` in `main.js` (Windows only) and
  `getLogonTasks` in `preload.js`.
- New `logon tasks` card in the startup budget section: one button reads the
  list, four stat tiles (tasks, at logon, at boot, disabled), rows with the
  task path, trigger, command and state (`enabled`, `disabled`, `hidden`), an
  empty state, and a `copy summary` button. Read-only, no admin rights.
- New tests: `test/logon-tasks.test.js` covers the parser, the encodings, the
  built-in filter, the states, the summary, the detail line, the copy text,
  the missing folder and the file cap; `test/round90.browser.test.js` covers
  the card at 1920, 1440 and 390 px, the copy button and the error path.
- New renders: `docs/renders/ezuryseth-logon-tasks-1710-*.png`.

## Left for later

- Fast Startup status (`HiberbootEnabled`) and Storage Sense status are small
  read-only facts that fit the boot and storage cards. They were not part of
  this card and can be a small follow-up.

## Rules kept

- Read-only: no task is changed, disabled or deleted, and no admin prompt is
  shown.
- Bounded: the task folder walk has a time budget, a depth limit and a file
  cap, so the card cannot hang the app.
- Honest states: disabled and hidden tasks are named, built-in tasks are
  counted and left out, and a task file that cannot be read is counted in the
  detail line.
- Basic English in every label, guidance line and doc.
