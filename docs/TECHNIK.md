# Technical Notes

The original hardware tests used a TI-Nspire CX II-T CAS with OS 6.30.119 on macOS.

## Architecture

```
Renderer (src/) → preload.js → main.js → host.js ⇢ usb-host.js → calcops.js → calc.js → nspire.js → USB
                                         (monitor)  (separate process)
```

- `main.js` delegates USB access to the helper process. The window stays responsive if the helper hangs or crashes.
- `host.js` sends a heartbeat every three seconds and restarts the helper after 15 seconds without a reply. After more than four crashes within a minute, it waits 30 seconds.
- On shutdown, the helper releases the calculator and exits using `SIGKILL`. A normal exit can crash the USB library while its thread is still running.
- `calc.js` runs one operation at a time, prioritizing key presses, then file operations, then screen updates. It treats a 30-second silence as an unresponsive calculator.

## Calculator Services

| Service | ID | Purpose |
|---|---|---|
| Info | `0x4020` | Name, OS, storage |
| Screen | `0x4024` | 320 × 240 RGB565 with run-length encoding, about 75–100 ms per frame |
| Keys | `0x4042` | Key presses |
| Files | `0x4060` | List, read, write, and delete files |

## Key Presses

Each key press starts with `01 00 00 80` followed by 26 bytes with `p[4] = 0x08` and `p[5] = 0x02`.

- Named key: `p[6] = code >> 16`, `p[8] = code >> 8`, `p[24] = code & 0xFF`
- Unicode character: `p[6]` and `p[7]`, low byte first

`electron/keys.js` defines the codes based on `keysnsp.h` from tilibs.

- **Keep a single key connection open.** The calculator creates one thread per connection and cleans it up later. A new connection per key press could restart the calculator.
- **Use `0x00E300` for `CTRL_BACK_SPACE`.** The `keysnsp.h` value (`0x00E304`) leaves Ctrl latched on the calculator.
- Ctrl latched on the physical calculator applies only to its own keypad.
- `CTRL_HOME` maps to the Doc key. `0x00E100` opens the template picker.
- A new connection closes any open menus and dialogs on the calculator.
- Number and letter keys select menu items on the home screen.

### Mouse Input

The position fields in a key packet have no effect, and the protocol has no documented pointer message. `src/maus.js` emulates mouse input with key presses. It finds the blue highlight on the screen, moves it to the clicked row with arrow keys, and presses Enter after the highlight reaches the row.

## Releasing the Connection

- The app releases the calculator after eight seconds of inactivity (`IDLE_MS`) so other programs can use it.
- `Calculator.close()` resolves after the device closes. libusb can return the same device object on the next open, so a delayed close could interrupt that new connection.

## Windows

The CX II provides Microsoft OS Descriptors with the `WINUSB` identifier and DeviceInterfaceGUID `{A532D1A2-13A7-4099-94BE-C74535E35EAF}`. Windows 10 and 11 bind the built-in WinUSB driver on first connection. The `usb` package uses it through libusb.

On WinUSB, `libusb_reset_device` resets endpoints only. After a clean disconnect, the calculator may stay silent on the next open and skip the NNSE handshake. A USB reset on macOS previously masked this behavior.

After claiming the interface, `Calculator.open()` uses SET_INTERFACE (alternate setting 0) to restart the handshake. On Windows, the read loop waits up to ten seconds for a reply on that connection, then releases the interface and displays a message. On macOS and Linux, the app also tries a USB reset if no reply arrives. CLEAR_FEATURE(ENDPOINT_HALT), SET_CONFIGURATION, and custom NNSE packets did not restart the handshake in testing.

Reads use 1,536-byte blocks, a multiple of 512, to prevent libusb overflow errors on Windows.

## .tns Documents and the Page Sorter

`electron/tns.js` reads and writes the entire format, based on Hackspire, Luna, TnsTools, and rust-tns.

- The ZIP container starts its first local header with `*TIMLP` and four digits. The end of the directory starts with `TIPD`. Untouched entries, including images, Python files, and unchanged problems, remain byte-for-byte identical.
- Method 13 XML entries have a 40-byte header encrypted with a fixed 3DES key. The header contains `TIEN0100`, a block size of 0x400, a starting value, and 21 bytes of key material (three 7-byte components for 3DES). The rest uses 3DES in counter mode (starting value plus block number modulo 1024) and raw compression.
- The unpacked entry starts with `TIXC0100-1.0?>`, followed by TI’s compact XML format. Its tag dictionary holds up to 256 names, and some text uses 4-bit pairs from two tables. `encodeTixc` writes a valid representation. The app reads and compares newly written files before returning them.
- TI computes the checksum and size over the unpacked XML, including the header `<?xml version="1.0" encoding="UTF-8" ?>`. Luna computes both over stored bytes. `sizeRule` preserves the rule each file uses.
- The ordered `<card>` elements in `ProblemN.xml` represent pages. `<nps>` in `Document.xml` stores the problem count. A new problem inherits the header and variables (`<sym>`) from the original problem that supplied the most pages.
- The original tests read 15 calculator documents from TIMLP0400 through TIMLP0905 and verified byte-for-byte preservation with no edits. Reordered, split, and renamed documents opened with the new order on a CX II running OS 6.3.
- To replace a file on the calculator, the app rereads it and compares it with the opened version by SHA-1. It then writes a temporary `… (saving).tns` file, checks its size, deletes the original, and renames the temporary file.

## Interface

- Chromium emits MP4 data only at keyframes, so recording uses `videoKeyFrameIntervalDuration: 2000`.
- On macOS, Electron’s `vibrancy` gives the window a translucent background. CSS supplies the glass effects.
- The macOS menu sends command names to the renderer, which runs the commands through `C` in `index.html`.
- Display scaling uses smoothing. An earlier upscaling filter produced a worse image in testing.

## Tests

| Command | Calculator required | Coverage |
|---|---|---|
| `npm test` | No | File commands, Page Sorter, formulas, keypad, TI software detection, and updates |
| `npm run test:calc` | Yes | Transfers. Leaves a “Document Deleted” notice on the calculator. |
| `npm run test:usb` | Yes | USB connection release and interruptions |
| `npm run test:tns -- <folder>` | No | Reads and writes real `.tns` files in memory. Leaves the original files intact. |

Save open calculator documents before running tests that send key presses.

The original test suite did not cover unplugging during recording, recording while the window is minimized, or sorting exam-mode documents and files older than TIMLP0400.
