# P.R.T.S. user guide

[Back to the README](../README.en.md) · [简体中文](guide.md)

Open **Settings → P.R.T.S.** in DSH to enable the theme or toggle the startup sequence. Click the **Rhodes Island emblem** in the upper left for the full settings panel. On narrow screens the category tabs move to the top.

[Conversations and avatars](#conversations-and-avatars) · [Backgrounds](#backgrounds) · [Session previews](#session-previews) · [Sidebar and cursor](#sidebar-and-cursor) · [Particle emblems](#particle-emblems) · [Import and backup](#import-and-backup) · [AI tools](#ai-tools) · [Troubleshooting](#troubleshooting)

## Conversations and avatars

Choose **Classic** or **Baker** under Conversation theme. Both styles preserve native questions, tasks, execution requests, and file review. Baker adds round avatars and chat bubbles.

1. Select Baker, click the user or AI avatar, and upload an image up to 5 MB. Animated images use the first frame.
2. Drag to reposition and zoom with the slider, wheel, or trackpad. Confirm to save. You can crop the original again later or restore the default.
3. [Export a theme with assets](#import-and-backup) before replacing an original you want to keep. Replacing it discards the old file.

By default, only the first visible reply in a turn shows an avatar. If DSH is set to “Final answer only”, the avatar follows the remaining visible reply when you collapse the steps. Turn off avatar grouping to show an avatar on every reply.

The optional loading animation hides incoming Baker text behind three dots until the reply finishes or is interrupted. It is off by default.

**Timeline.** Click the progress bar above the composer to open or close the task tree. The double diamond marks the percentage completed. With segmented progress on, teal shows completed work, blue shows work in progress, gray dashes show pending work, and orange stripes show blocked work. Hover over a segment to see its tasks. While work is active, a light travels to the diamond above the composer and in the task tree overview. The diamond pulses as the light arrives, then arrows travel along the blue section. The diamond moves only when the completed percentage changes. In the task tree, the branch lines stay still. The running task’s diamond pulses, then arrows move across its progress bar. Collapse the branch to see the same cue on the parent task. Each cycle runs for about 3 seconds, then pauses for 1.5 seconds before repeating.

**Goals.** Set a goal with `/goal` to see a small card above the composer. Blue means ongoing, amber means inactive, gray means paused, and red-orange means blocked. Hover over a blocked goal to see why. Use the buttons on the right to edit, clear, pause, or resume the goal.

## Backgrounds

In Conversation background, choose a mode, upload the image, and confirm. You can drop one file at a time onto its upload area. PNG, JPEG, WebP, and AVIF images up to 10 MB and 40 megapixels are supported. The server converts them to WebP within 3840 × 2160.

| Goal | Action |
| --- | --- |
| Cover the whole interface with one image | Choose Full background |
| Use different images for the sidebar and conversation | Choose Split background and upload each image separately |
| Show the conversation image through the sidebar | Use Split background with only the conversation image |
| Hide the wallpaper temporarily | Select Default background to keep the uploaded files |
| Keep a face in view when cropping | Choose Protect important area. Move or resize the box and compare the landscape, portrait, or sidebar previews |

The crop tries to keep the whole selection visible. If that is impossible, it favors the horizontal center and the top edge. Replacing an image clears the old selection. Removing or replacing an image deletes the previous file.

**If text is hard to read**, increase the background dimming first, then lower transparency for the affected area. Adjust the left, right, and settings sidebars, Baker bubbles, and Classic user messages separately. Higher transparency reveals more of the image. With a background active you can also adjust blur from 0 to 32 px. Drag to preview, release to save, or press Esc to cancel.

Split and Full backgrounds keep enhanced composer glass on. Returning to Default restores your previous choice. Plugin and settings pages also show the conversation or full background.

## Session previews

Under Accessibility → Session previews, enable the states you want to see. Hover over a status count beside the workspace heading, then hover over a session in the list.

| State | What you can do |
| --- | --- |
| Running | Check whether the model is thinking or writing, view tool progress, and read completed replies. The default is the latest five |
| Pending | Review questions or approval requests. You can respond directly when the preview has a submit button |
| Completed | Read the final reply for this turn |

Hover over the tool entry to see the call history. For Bash and PowerShell calls without a description, the history shows a command summary. A foreground command is marked as failed if it exits with a nonzero code, reports a null exit code, or is terminated by a signal. If DSH moves a command to the background after a timeout, the preview shows “已转后台” (moved to the background). Check the conversation for the final result.

Starting with DSH `0.3.0-rc.3`, some requests have a time limit. The preview shows how many seconds remain. For the Computer Use introduction and permission requests, open the session to review the details and respond. Hovering over these read-only previews leaves the countdown running.

You can choose whether the preview follows a session when it finishes running or you resolve a request. By default, double-click the preview body or blank space to open that session. A count appears only when at least one session has that status.

## Organize workspaces

Click the double chevron just left of the search button in the Workspaces toolbar to keep the current workspace, keep recently used workspaces, or collapse all groups. The main menu shows how many groups will collapse. For each time interval, the recent usage submenu shows how many groups will stay open and how many will collapse. Only visible, expanded groups count. Both numbers update as you edit the custom interval. Undo reopens the groups collapsed by the last action until you reload the page. Organizing only affects the sidebar. Running tasks and session history stay intact. The button is hidden in flat view.

- By default, groups with running sessions (including subagents) or pending requests stay open. You can also keep groups with unread results open. Tree view preserves their ancestors. Groups you already collapsed stay closed.
- The recent option always keeps the current workspace. Choose 5, 15, 30, 60 or 180 minutes, or enter a custom interval. The 15-minute window includes the last 5 minutes. Groups you already collapsed stay closed.
- Switching sessions updates the visit time only for the workspace you switch to. Switching sessions within a workspace or manually expanding it also counts as a visit. Newly discovered groups start with a full interval.
- Running sessions and subagents always count as recent, even with the running option unchecked. The timer restarts when your browser detects that a task has stopped. The organizer uses the later of the browser's local record and the latest session update reported by DSH.
- Under Accessibility → Organize workspaces, choose Off, Standard or Presets only. Off hides the sidebar button and keeps your presets. Standard shows both the built-in actions and your saved presets.
- Presets only becomes available when you save your first preset. With one preset, clicking the button runs it immediately. With several, the menu lists only your presets. Deleting the last preset switches the mode back to Standard.
- After a preset runs, a message shows how many groups collapsed and offers Undo for five seconds. If no groups qualify, the reason appears in the menu or, for a single-click action, below the button.

## Sidebar and cursor

- **Card height.** In Sidebar cards, Auto normally uses 36 px and switches to 32 px for mouse devices with a viewport height of 820 px or less. Manual mode lets you set workspace and session cards separately from 32 to 48 px.
- **Colors.** Set the spine color for workspaces, sessions, and the current session separately. Pick a preset or edit HEX and RGB values. Linking day and night colors uses the current palette for both. Unlinking restores the other palette.
- **Pinned sessions.** In Sidebar cards, choose one marker for all pinned sessions. The options are Ch’en’s Chi Xiao (default), Guard Amiya’s sword from the outfit “于万千宇宙之中”, Skadi’s sword, Lappland’s paired swords “幼狼的牙齿”, La Pluma’s scythe, and the native pin. If pinning or unpinning moves the card, the weapon lands or withdraws once the card settles. Single swords sink into the card at an angle. Lappland’s dark blade lands first, then the silver blade crosses in front of it. The tip of La Pluma’s scythe hooks into the card, and the long handle swings down to the right and settles. Select the same weapon again to replay its preview. The marker stays still when the theme reduces motion.
- **Active session effect.** Under Sidebar cards, choose a playback mode separately from the style. Choose vibrating sand (default), flow lines, or electric arcs. Glow applies only to flow lines.
  - **Off** hides the effect and keeps the style, colors, and speed. If you previously disabled the effect, it stays off.
  - **Smart power saving (default)** lets the sand settle and the arc flatten into a horizontal line after 15 seconds without input. Flow lines keep their selected speed at about 12 frames per second. Move the pointer, click, scroll, or press a key to resume. Streaming replies do not reset the timer.
  - **Always save power** keeps the sand and arc still and limits flow lines to about 12 frames per second. Only flow lines show the speed control in this mode.
  - **Continuous playback** keeps the effect running at the selected speed during inactivity. All modes respect the theme’s motion setting and pause when the card is offscreen.
- **Hover waveform.** With motion enabled, the bars start moving and the indicator pulses after you hover over a session card for 100 ms. After three seconds without pointer movement, the bars shrink to the baseline and the indicator fades out. Move the mouse within the card to bring them back smoothly.
- **Cursor and motion.** Under Interaction → Interaction behavior, Motion follows the current device’s system preference by default. Choose On to enable P.R.T.S. animations independently, without changing system or DSH settings. Off reduces decorative motion and keeps essential status feedback. When the system requests reduced motion, a label beside Theme settings indicates whether the theme follows or overrides that preference. You can also choose the system or PRTS native cursor. The native cursor shows press feedback on controls and ripples over non-interactive hand-cursor areas. Text selection, dragging, and resizing keep their own cursors. The retired experimental follow cursor falls back to the native cursor.

## Signal anomalies

- **A gaze from the past.** Horizontal dialogue is always centred below the eye. Vertical lines appear on the left or right and switch to a horizontal line below the eye when space is tight. Characters appear 80 ms apart on every line. Each geometric symbol resolves into part of the character or letter, then the full glyph. Punctuation appears in one step after the symbol. Commas add 100 ms, internal full stops and deliberate line breaks add 200 ms, and an ellipsis adds 300 ms. When a break coincides with punctuation, only the longer pause applies. Emphasized words appear at 1.36 times the regular size. The pupil responds as the second emphasized phrase appears. The lid appears line by line as the signal arrives. Some lines briefly drop out and return. As the gaze shifts, a few rows along the trailing edge of the iris fall behind and catch up in two steps. Missing rows and colour traces clear during a blink and can return as the lid lifts. During the search, eye contact and the smile, strips along the eyelid or corner occasionally disappear, exposing the background. The location, depth and timing vary with each appearance. Some gaps flicker once. Others grow towards the iris or reopen just as the missing rows return. Thin cyan and magenta traces split along the torn edges and can linger briefly as the image recovers. About four in ten of these breaks extend towards the centre in narrow strips that can briefly cross the pupil or erase part of the diamond. Small gaps stay within the eye. Deeper breaks pull nearby text sideways along the same rows, leaving a brief trace of colour as the eye recovers. A severe break through the pupil can stretch across the transcript. The gaps clear for a moment as the gaze settles and the diamond lights up. The eye, caption and interference stay within the conversation transcript. The sidebar, header and composer remain clear even during connection, crossover and signal loss. At eye contact, the diamond pulses once and a pink-violet glow spreads below the lower lid. As the scene ends, fragments of the text shift, blur and fade away. The effect is skipped on phones, in windows up to 640 pixels wide, and when the theme reduces motion. She closes her eye after the first greeting, “好久不见。” (“Long time no see.”). Later lines are random and skip the last one shown. There is a 35% chance of signal loss and a separate 2% chance of a special disconnect line. In another 8% of appearances, interference follows eye contact and the diamond pulse. Starting on the right, strips of Priestess’s eye drop out to reveal Amiya’s eye underneath. The gaps widen and retreat in bursts, always leaving part of the violet iris and diamond outline in view. The line stays visible, and Priestess smiles once the signal returns. A crossover never coincides with a disconnect. A short line with a natural close lasts nine seconds. Longer scenes leave the full line visible for at least two seconds before fading. About one in five ordinary signal losses interrupts the search before any text appears. All other signal losses, including the special disconnect, leave the complete line visible for at least two seconds. During a disconnect, one side drops out and briefly returns. Bands of the image then slip sideways and disappear one by one, leaving a sliver of the iris until the signal cuts out. Use the Trigger condition menu to allow the effect only during Full access runs (default), allow it in all access modes, or turn it off. This setting never changes DSH permissions. You can set the opening chance and recurring frequency separately.
  - **Initial chance.** Each turn gets one independent draw at the start (1%–100%, default 15%). If selected, the gaze normally appears about 0.5 seconds later. If the page is busy or an approval or dialog is in the way, the gaze can still start within the first 5 seconds while the same turn is running in the foreground. After that, the opening is skipped. Every run sets the opening chance to 100% and still respects the minimum interval.
  - **Recurring frequency.** While a turn is running, the gaze can appear any number of times, even if the opening draw missed. Rare, Occasional (default) and Frequent correspond to mean waits of 60, 30 and 15 minutes. Each wait is drawn independently and may be shorter or longer. Off keeps only the opening draw.
  - **Minimum interval.** Choose Unlimited or 1, 5, 10, 15, 30 (default) or 60 minutes. The cooldown starts when the gaze appears and applies across sessions and tabs in the same browser. The random wait begins after the cooldown. With the defaults, appearances during a long turn average about an hour apart. Unlimited allows consecutive turns to show the opening gaze while recurring appearances still follow the selected frequency.
  - Switching sessions, hiding the page or reducing motion cancels a pending opening. These actions and requests for input also stop an animation already playing. Interrupted animations do not restart. The wait ends when the turn finishes.
- **Full access interference.** The effect starts about 0.25 seconds after switching to Full access. Light gives the page one brief sideways shift. Standard (default) keeps the original 0.36-second sequence of full-page tears, split colours and noise, with two fading echoes about a second apart. Off disables the effect. Selecting Light or Standard previews the main effect without changing access. Existing users keep Standard if previously enabled and Off otherwise. These effects work independently of the gaze settings. They are skipped on phones, in windows up to 640 pixels wide and when motion is reduced.

## Particle emblems

Under Particle emblems → Manage emblems, select one emblem for new sessions and 1–12 rotating emblems for Classic conversations. Press and hold to reorder, release to save, or press Esc to cancel.

1. Add an emblem or choose Preview / Replace. Upload PNG, WebP, or JPEG up to 8 MB and 16 megapixels. Transparent logos and monochrome silhouettes work well.
2. Zoom with the slider, drag to crop, and use the arrow keys for fine adjustments. In line-art mode, extract edges from color images or strokes from ink drawings. If details disappear, lower the threshold or set fragment cleanup to 0.
3. Choose Apply here to save. To keep editing on another DSH instance, use Export asset and import the `.prts-emblem.json` file there (maximum 12 MB).

Export custom emblems before resetting them. The server keeps about 200 drafts and protects the source files of active emblems when it removes older drafts.

## Import and backup

Choose Import and export at the bottom of theme settings. A `.prts-theme.json` file excludes conversations, accounts, and connection credentials. The import limit is 160 MB.

| Export option | Effect on import |
| --- | --- |
| Include custom assets (default) | Replaces settings, backgrounds and protected regions, avatar originals and crops, emblems and their order. Empty asset slots revert to defaults |
| Settings only | Updates preferences while keeping existing assets on the destination |

Check the summary and any unsupported fields before confirming. Settings missing from older files keep their current values. **Save the automatic backup download before importing.** Restore the previous configuration from the current page, or use the downloaded backup after a refresh.

You can cancel reading and exporting. Canceling an import or restore waits for the current write and then attempts a rollback. Final saves and rollbacks cannot be canceled. If the connection drops or someone edits the theme at the same time, check the result and restore the backup if needed.

**Third-party backup tools** that support the community [`dsh.dataDirs` v2 protocol](https://github.com/xiajiajun516/dsh-data-dirs) can discover the emblem, background, and avatar directories separately. Check backups before sharing them. A full directory backup may include unused emblem drafts and their original images. To transfer your theme preferences along with your assets, use the **Include custom assets** export option above.

## AI tools

AI tools → Allow AI theme customization is on by default and applies to all sessions on this instance. It is independent of the visual theme switch. Turning it off leaves only the read-only `prts_theme_status` tool and keeps manual controls available. This setting governs the theme's own tools and cannot restrict general-purpose tools.

Upload an image to a conversation and try one of these requests.

- “Set this as my Baker avatar and crop around the face.”
- “Use this as a full background and keep the person on the right visible. Show day and night previews first.”
- “Make a particle emblem from this image. Preview it and wait for my confirmation before applying it.”

Tools can use uploads and attachments returned in the current conversation. Read workspace images with `read_image` first. Images with the same name are ordered by their latest appearance in the conversation. The theme excludes its own previews from source images. Background previews simulate cropping and dimming without messages or controls.

| Task | Tools |
| --- | --- |
| Inspect, crop, or replace avatars | `prts_avatar_inspect`, `prts_avatar_apply` |
| Inspect, preview, save, and configure backgrounds | `prts_background_inspect`, `prts_background_preview`, `prts_background_apply`, `prts_background_configure` |
| Inspect, preview, and apply emblems | `prts_emblem_inspect`, `prts_emblem_preview`, `prts_emblem_apply` |
| Export, preview an import, and import | `prts_theme_export`, `prts_theme_import_preview`, `prts_theme_import` |

Saving an image and activating its background mode are separate steps. Check `activeSlots` before selecting a mode. Tool `opacity` values run in the opposite direction to the transparency slider.

Preview imports first, check what will change, and authorize the import before applying. The preview expires after 15 minutes and works only in the current session. Repeat the preview if files, settings, or assets change. The tool saves a backup attachment first and stops if backup fails.

## Troubleshooting

**Missing theme or no change after an update?** Check [DSH compatibility](../README.en.md#compatibility) and the profile used for installation. Restart the service and check that both the plugin and theme are enabled. Install pnpm if the command reports `pnpm not found`. Enable one global theme at a time to avoid conflicting styles.

**Who sees changes?** Connected pages on the same profile share preferences. Backgrounds, avatars, and emblems are stored under `$DSH_HOME/plugins/dsh-theme-prts/` on the instance and shared across workspaces and sessions. Avoid uploading images other users should not see.

**Settings failed to save?** Check the connection and server persistence, review the latest settings, then retry saving. Browser preferences migrate only if the server has no saved configuration. If the interface is unusable, use [safe mode](../README.en.md#recovery-and-removal).
