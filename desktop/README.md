# VetroAI Desktop Computer Control

Computer mode controls your **real** mouse, keyboard, and screen. A website on its
own can never do that — browsers block it for security, which is why every product
that does this (including ChatGPT's Operator and Claude's computer use) either ships
a small local app or runs a remote machine in the cloud. This is VetroAI's local app.

## Install (about 1 minute)

1. Download **`VetroAI-Setup-x.y.z.exe`** from the
   [latest release](https://github.com/vetrivel44-bit/vetroai-frontend/releases).
2. Double-click it. It installs for your user only, so there is no admin prompt and
   nothing to configure, then opens VetroAI automatically.
3. Go to **Computer mode** and click **Allow** when it asks for screen control.

That's it. No Node.js, no terminal, no build step.

Prefer not to install anything? Download **`VetroAI-Portable-x.y.z.exe`** from the same
release and just run it — it leaves nothing behind.

Windows may show a SmartScreen warning ("Windows protected your PC") because the app
isn't code-signed yet. Click **More info → Run anyway**, or use the portable build.

## Two ways it works (1.5.1 on)

- **Websites** (booking, shopping, searching) open in VetroAI's own browser window. It
  has its own mouse and keyboard, so you can go on using the computer; your mouse does
  nothing to that window until the task ends, and then it is yours to pay or sign in.
  Sign-ins made there are kept for next time. Closing it stops the task.
- **Apps on the computer**, and your own Chrome, are worked on your screen. On Windows a
  click takes the pointer for an instant and gives it back; typing there uses the one
  keyboard the computer has, so leave it alone while VetroAI types.

## Safety

- Control is off on every launch and must be approved each session.
- Windows shows an explicit confirmation dialog before enabling it.
- While VetroAI works, the edges of the screen glow and a pill at the top says what it is
  doing, with a **Stop** button. Neither appears in the screenshots VetroAI looks at, and
  both disappear the moment a task ends.
- Press **Ctrl+Shift+X** (or **Stop** on the pill) at any time for an emergency stop.
- The agent never takes the final click on installers, admin/UAC prompts, payments,
  credentials, or sending messages — it stops and hands those to you.
- Its own browser opens web pages only, and refuses to type in password, card, PIN and OTP
  boxes. It can't reach your files, apps, microphone, camera or location.
- Renderer code has no direct Node.js access.
- Mouse coordinates, action frequency, keys, typing length, and scrolling are validated.
- External links open outside the privileged desktop window.

## Building it yourself (maintainers only)

Users should never need this — CI builds the installer on every `desktop-v*` tag
(`.github/workflows/desktop-release.yml`), and it can also be run manually from the
Actions tab.

```bash
npm --prefix desktop ci
npm --prefix desktop start       # run it locally
npm --prefix desktop run dist:win  # installer + portable build in desktop/dist
```

The production site reaches the bridge only inside this Electron wrapper, through
`window.vetroDesktop`.
