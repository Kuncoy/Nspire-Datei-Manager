# Changelog

## Unreleased

- Use a blue accent in light and dark mode. Always smooth the calculator display and show secondary functions on the keys when Ctrl is active.
- **Help → Check for Updates** finds the latest stable version and a matching installer.
- The calculator status updates while the app is idle if TI-Nspire Student Software opens.
- The app reconnects automatically after temporary USB contention.
- On Windows, the app shows a message within a few seconds if the calculator does not answer during connection.

## 1.3.0 – December 9, 2026

### Page Sorter

- Select a `.tns` document and choose **Sort Pages** (⌘P or Ctrl+P, the toolbar, or the context menu). Works with files on the computer and the calculator.
- View problems as groups of page tiles with each page’s app type and a text preview.
- Drag pages within or between problems. Use ⌘-click or Shift-click to select multiple pages.
- Drag problem headers to reorder them. Rename or remove existing problems, or create one by dropping pages into the new problem area.
- Delete pages, move them with ⌥← or ⌥→, and undo or redo edits.
- When pages move to another problem, their variables stay in the original problem. The app shows a notice.
- **Save** verifies the new file before replacing the original and keeps the last 40 backups in the `Sicherungen` folder. **Save as Copy** writes a separate file.
- The app detects external file changes before saving and prevents overwrites.

## 1.2.1 – December 9, 2026

- Windows 10 and 11 recognize the calculator as a WinUSB device. The app can connect with the built-in driver.
- Establish the Windows connection using SET_INTERFACE so reconnecting works without resetting the USB device.
- Read USB data in multiples of 512 bytes to prevent overflow errors on Windows.
- Show a clearer message while Windows is still setting up the calculator.
- Verify that the packaged app contains the USB library during GitHub builds.

## 1.2.0 – December 8, 2026

### Remote Control

- View the calculator’s screen live with optional smoothing.
- Use the on-screen keypad with red Ctrl shortcuts, or type with the computer keyboard. Ctrl and Shift work with both.
- Write formulas in the app, send them to the calculator, and save frequently used formulas.
- Use the mouse or trackpad to click menus, drag, scroll, and open context menus.
- Copy or save screenshots and record the screen as MP4.

### Interface

- Add a translucent floating sidebar and glass effects on macOS.
- Match the system appearance and accent color, or choose a theme under **View → Appearance**.
- Put macOS commands in the system menu bar.
- Keep file commands in a top toolbar with tooltips and keyboard shortcuts.
- Show files from open folders in the folder tree.

### Stability

- Run USB access in a separate process and restart it when needed.
- Reuse a single connection for key presses. Opening a connection for each press could restart the calculator.
- Keep the connection stable when Remote Control is closed and reopened quickly.
- Save the current recording when quitting the app.

## 1.1.1

- Hold the calculator connection during operations. Connect or disconnect the cable at any time.
- Wait for TI-Nspire Student Software to release the calculator before connecting.

## 1.1.0

- Manage files directly on the calculator using the USB protocol from libnspire.

## 1.0.0

- File manager for macOS and Windows.
