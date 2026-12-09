# Nspire File Manager

Manage TI-Nspire files on your computer and directly on the calculator over USB. Nspire File Manager runs on **macOS and Windows** and supports the TI-Nspire CX II series, including the **CX II-T CAS**.

Choose **View → Appearance** to follow the system theme or select light or dark mode.

## Installation

Check the [Releases page](https://github.com/Kuncoy/Nspire-Datei-Manager/releases) for published installers. You can also build the app from source.

| System | Installer |
|---|---|
| Mac with Apple silicon | `Nspire-Datei-Manager-<version>-mac-arm64.dmg` |
| Mac with Intel processor | `Nspire-Datei-Manager-<version>-mac-x64.dmg` |
| Windows 10 or 11 (x64) | `Nspire-Datei-Manager-<version>-win-x64.exe` |

On macOS, open the DMG and drag the app to Applications. The build is not notarized, so macOS may block the first launch. On Windows, run the installer to add Start menu and desktop shortcuts.

Choose **Help → Check for Updates** to check the original project's stable releases and download a matching installer. Quit the app before installing an update.

## Connect the calculator

1. Plug the calculator in via USB and turn it on. You can do this while the app is open.
2. Once connected, the device appears under **Calculator** in the sidebar. The status bar shows its name, OS version, and free storage.
3. You can disconnect at any time. If a transfer is in progress, the app stops it and shows a message.

The app releases USB after a short idle period. Quit TI-Nspire Student Software completely if it is open. The app will retry the connection automatically. If the calculator still does not respond, make sure it is on and reconnect the cable.

Drag files between the computer and calculator to copy them. You can open folders, rename files, and create folders on either device. Deleting a file from the calculator is permanent.

### Windows USB setup

The CX II series uses the WinUSB driver built into Windows 10 and 11. Windows sets it up when you connect the calculator for the first time.

If Windows has not set up the calculator, unplug the cable, wait a few seconds, and reconnect it with the calculator switched on. Look for **TI-Nspire(tm) CX II Handheld** under **Universal Serial Bus devices** in Device Manager. If you previously installed a different driver using Zadig, the CX II should use WinUSB.

## Control the calculator

Select **Control Calculator** in the toolbar or the **Calculator** menu. The shortcut is **Cmd+T** on macOS or **Ctrl+T** on Windows.

- **Live screen.** The enlarged display uses smoothing. **Copy Image** and **Save Image** produce a 1,280 × 960 image from the calculator's 320 × 240 screen.
- **Recording.** Record at 1,280 × 960 without audio. Choose a destination when you stop recording.
- **Mouse and trackpad.** Click a menu item or list row to select it. Dragging and scrolling simulate the arrow keys. Right-click opens the calculator's context menu.
- **Keypad.** The layout follows the CX II-T CAS. Tap **Ctrl** to reveal secondary functions for the next press. For example, **x²** switches to **√**. You can also hold **Ctrl** or **Shift** on your computer while clicking a key. **trig**, **π**, **?!**, and **∞β°** open app palettes. The templates key opens the math template palette on the calculator.
- **Typing.** Click the screen before typing. Enter, Escape, Tab, the arrow keys, and Backspace map to calculator keys. **Cmd+C**, **Cmd+X**, and **Cmd+Z** on macOS use the calculator's Ctrl shortcuts. Use **Ctrl** on Windows.
- **Formulas.** Use **Enter Formula**, then **Cmd+Enter** or **Ctrl+Enter** to send a formula. **Math** mode formats exponents and signs, as in `x=(-b+√(b^2-4ac))/(2a)`. **Text** mode types what you enter. **Save Formula** lets you reuse formulas later.

Open the right field before typing. For example, use Scratchpad or insert a math box in Notes. On the home screen, digits can activate menu items. Use Tab, arrows, and Enter to navigate icons, graphs, and dialog buttons. The hints and capture shortcuts are available on the calculator itself. Unplugging USB stops typing and discards queued keystrokes.

## Sort pages

Select a `.tns` document and choose **Sort Pages** from the toolbar, context menu, or **File** menu. The shortcut is **Cmd+P** or **Ctrl+P**. The sorter works with files on the computer and the calculator.

- Each problem is a group. Each page shows its number, app type, and a text preview. Blue page numbers indicate moved pages.
- Drag pages within a problem or between problems. Hold **Cmd**, **Ctrl**, or **Shift** while clicking to select several pages. **Option+Left/Right** on macOS or **Alt+Left/Right** on Windows moves the selection one place.
- Drag a problem's heading to reorder it. Click its name to rename it. Drop pages on **New Problem** to create a group containing them.
- Choose **Remove** or press Backspace or Delete to remove selected pages. Use **Cmd+Z** or **Ctrl+Z** to undo, and **Cmd+Shift+Z** or **Ctrl+Y** to redo.
- **Save** replaces the file. **Save as Copy** writes a separate `(sorted).tns` file next to it.

The app backs up the original before replacing it and keeps the 40 newest backups. Open them with **Backups**. Reopen a document if it changed elsewhere. Close documents on the calculator before saving them from the app so the calculator does not overwrite the new copy.

Variables belong to their original problem. Pages marked **Variables** may need recalculation after you move them. A document can contain up to 50 problems, with up to 50 pages each.

## Manage files

- Browse your computer and calculator in the sidebar. The app uses `Documents/TI-Nspire CX` as the default working folder when it exists.
- Search and sort by name, type, size, or modification date.
- Drag files to move them within the same device. Hold **Option** on macOS or **Ctrl** on Windows to copy.
- Cut, copy, paste, duplicate, rename with **F2**, create folders, import, and export.
- Double-click a `.tns` file to open it in TI-Nspire Student Software. For files on the calculator, the app opens a local copy.
- View OS, storage, and boot versions under **Calculator → Calculator Information**.

## Development

Requires Node.js 20 or later. [Node.js](https://nodejs.org)

```bash
npm install
npm start            # Launch the app
npm test             # Run automated tests and the desktop self-test
npm run test:calc    # Test transfers with a connected calculator and a temporary folder
npm run test:usb     # Test USB release and recovery with a connected calculator
npm run dist:mac     # Build DMG installers on macOS
npm run dist:win     # Build the Windows installer
```

| File | Purpose |
|---|---|
| `src/index.html` | App interface and browser demo |
| `src/steuern.js` | Calculator control and formula entry |
| `src/tasten.js`, `src/maus.js`, `src/bild.js` | Keypad, mouse input, scaling, and recording |
| `src/sortierer.js`, `electron/tns.js` | Page sorter and TI-Nspire document handling |
| `electron/main.js`, `electron/preload.js` | Desktop windows, file commands, and renderer bridge |
| `electron/host.js`, `electron/usb-host.js`, `electron/calcops.js` | USB worker and its commands |
| `electron/calc.js`, `electron/nspire.js` | Calculator connections, transfers, and USB protocol |
| `electron/keys.js` | Key codes and text-to-keystroke conversion |
| `electron/updates.js` | Release checks and installer selection |
| `.github/workflows/build.yml` | GitHub installer builds |

See the [technical notes](docs/TECHNIK.md) for USB behavior and known limitations and the [changelog](CHANGELOG.md) for version history.

## Publish a release

Update the version in `package.json` and `package-lock.json`, then update the changelog. Commit the changes and push a new version tag. GitHub Actions builds the macOS and Windows installers and attaches successful builds to the release.

## License

GPL-3.0-or-later. See [LICENSE](LICENSE). The USB protocol implementation is based on Fabian Vogt and contributors' [libnspire](https://github.com/Vogtinator/libnspire).

## Acknowledgments

This project started as a fork and continues here as a standalone project. Thank you, HaserAi, for creating the original. Your work inspired me and gave me the motivation to keep developing it. [HaserAi's original project](https://github.com/HaserAi/Texas_Instruments_TI-nspire_CXII-T_CAS)
