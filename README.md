# VOXDROP — WhatsApp Audio Sticker Studio

Created by **Chamalsha Liyanage**.

Create native WhatsApp Beta audio stickers (512×512 static or animated WebP with EXIF pack metadata + trimmed 48kHz Ogg/Opus sound tracks) and send them directly through WhatsApp **Link a Device**—running 100% locally with zero public server required.

## Prerequisites
- **Node.js 20+** ([nodejs.org](https://nodejs.org))
- **FFmpeg** installed on your system PATH (or `ffmpeg.exe` + `ffprobe.exe` placed beside `VOXDROP.exe`):
  - Windows: `winget install Gyan.FFmpeg`
  - macOS: `brew install ffmpeg`
  - Ubuntu / Debian: `sudo apt install ffmpeg`

## Run Locally via Terminal

Open a terminal inside the project folder and run:

```bash
npm install
npm run dev
```

Then open **`http://127.0.0.1:3000`** in your browser.


## Use on Android

### Option 1: Install as an Android App over Wi-Fi (Fastest)
1. Start VOXDROP on your PC (`npm run dev` or double-click `VOXDROP.exe`).
2. Open the **Link & Local** tab for your PC's Wi-Fi QR code (e.g. `http://192.168.1.42:3000`).
3. Scan the QR code with Chrome on your Android phone (same Wi-Fi).
4. Tap **Install App** in the top bar (or Chrome menu → **Install app** / **Add to Home screen**) to launch VOXDROP full-screen from your home screen.

### Option 2: Run Completely Standalone on Android (No PC Needed)
1. Install **Termux** from [F-Droid](https://f-droid.org/packages/com.termux/).
2. Copy or clone the VOXDROP project folder into Termux and run:
   ```bash
   pkg update -y && pkg install -y nodejs-lts ffmpeg && npm install && npm run dev
   ```
3. Open **`http://127.0.0.1:3000`** in Chrome on your phone and tap **Install App** for a standalone home-screen icon.


**WE DO NOT SAVE YOUR LOGGED INFO, YOUR PRIVACY IS SAFE**

## Privacy & Local Storage
- Linked WhatsApp credentials are saved locally in `.data/wa-auth/`.
- Encoded `.webp` and `.ogg` sticker files are stored locally in `.data/stickers/`.
- Media is encoded locally with FFmpeg and sent directly to WhatsApp through your own Linked Device session.
