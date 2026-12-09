# Nspire File Manager

**Free, open-source file manager for TI-Nspire CX II calculators.** Use it as an alternative to TI-Nspire CX Student Software for USB file transfers on Windows and macOS. You can also organize `.tns` documents and control the connected calculator from your desktop.

## Download

| System | Installer |
| --- | --- |
| Windows 10 or 11 (64-bit) | [**Download for Windows**](https://github.com/Kuncoy/Nspire-Datei-Manager/releases/download/english-v1.3.0/Nspire-File-Manager-1.3.0-English-win-x64.exe) |
| Mac with Apple silicon | [**Download for Apple silicon**](https://github.com/Kuncoy/Nspire-Datei-Manager/releases/download/english-v1.3.0/Nspire-Datei-Manager-1.3.0-mac-arm64.dmg) |
| Mac with Intel | [**Download for Intel Mac**](https://github.com/Kuncoy/Nspire-Datei-Manager/releases/download/english-v1.3.0/Nspire-Datei-Manager-1.3.0-mac-x64.dmg) |

**Windows.** Open the `.exe` and follow the installer. The app appears in the Start menu as **Nspire File Manager**.

**macOS.** Open the `.dmg` and drag the app into **Applications**.

[All releases](https://github.com/Kuncoy/Nspire-Datei-Manager/releases)

## Connect your calculator

1. Turn on your TI-Nspire CX II and connect it with a USB cable. It appears under **Calculator** in the sidebar.
2. Drag files between your computer and calculator, or select **Control Calculator** to open the live screen.

If the calculator doesn’t appear, quit TI-Nspire Student Software and reconnect the USB cable. Windows 10 and 11 include the WinUSB driver.

## Features

- **File management.** Transfer files and folders between your computer and calculator.
- **Page Sorter.** Reorder pages and problems in `.tns` documents. Save a copy or replace the original with an automatic backup.
- **Calculator control.** View the live screen, use the on-screen keypad or computer keyboard, and send formulas. Copy screenshots or record the screen.

## Build from source

The app targets Windows 10 and 11 (64-bit) and macOS (Apple silicon and Intel). Install [Node.js 22](https://nodejs.org/) and run the following from the repository root.

```sh
npm ci
npm start
```

| Command | Purpose |
| --- | --- |
| `npm test` | Run automated tests without a calculator |
| `npm run dist:win` | Build a Windows installer on Windows |
| `npm run dist:mac` | Build macOS disk images on macOS |

See the [changelog](CHANGELOG.md) for version history and the [technical notes](docs/TECHNIK.md) for implementation details and known limitations.

## License

[GPL-3.0-or-later](LICENSE). The USB implementation is based on [libnspire](https://github.com/Vogtinator/libnspire) by Fabian Vogt and contributors.

## Acknowledgments

This standalone project began as a fork. Thank you, HaserAi, for creating the original and inspiring me to continue developing it. [Original project](https://github.com/HaserAi/Texas_Instruments_TI-nspire_CXII-T_CAS)
