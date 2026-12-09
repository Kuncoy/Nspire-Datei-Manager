# Nspire File Manager

A desktop app for managing TI-Nspire CX II files, organizing `.tns` documents, and controlling a calculator over USB.

## Features

- **File management.** Transfer files and folders between your computer and calculator.
- **Page Sorter.** Reorder pages and problems in `.tns` documents. Save a copy or replace the original with an automatic backup.
- **Calculator control.** View the live screen, use the on-screen keypad or computer keyboard, and send formulas. Copy screenshots or record the screen.

## Getting started

The app targets **Windows 10 and 11 (x64)** and **macOS (Apple silicon and Intel)**. It supports the **TI-Nspire CX II series**, including the **CX II-T CAS**.

Install [Node.js 22](https://nodejs.org/) and run the following from the repository root.

```sh
npm ci
npm start
```

Connect the powered-on calculator over USB. It appears under **Calculator** in the sidebar. Quit TI-Nspire Student Software if it is using the connection. Windows uses the built-in WinUSB driver.

Select **Control Calculator** to open the live screen. To rearrange pages, select a `.tns` file and choose **Sort Pages**.

## Build and test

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
