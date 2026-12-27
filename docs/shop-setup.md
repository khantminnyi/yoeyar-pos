# setting up the shop laptop

## windows, the short way

on this computer: `node scripts/make-usb.mjs`, then copy the `yoeyar-usb` folder it makes (next to the repo) to a usb stick.

on the shop laptop: open the folder on the stick, double click `setup.cmd`, press Yes when windows asks. that's it. it needs no internet and nothing installed first. it

- puts everything in `C:\yoeyar-pos`, with its own node
- builds it and puts in the menu from `menu.txt`
- lets the tablets through the firewall, stops the laptop sleeping, starts the server when windows starts
- makes the desktop icon, opens the shop in the browser as the owner and shows the address for the tablets

updating is the same: make the stick again, close the server window, run `setup.cmd` again. orders, menu and staff stay.

staff logins start as easy ones (0000 owner, 1234 cashier, 1111 and 2222 waiters, 3333 food, 4444 tea). the owner sees and changes them in the admin screen. they're in this repo, so change the owner one before the shop can be opened from outside.

still by hand: the router (below) and the tablets.

## wifi

- the tablets and the laptop go on the same router. it doesn't need internet, orders keep working when the line is down
- laptop by cable if it reaches, wifi is fine too
- use a password only staff know. customers get a different wifi (guest network on most routers), and guest wifi won't work for the tablets because it blocks them from reaching the laptop
- in the router give the laptop a fixed ip (dhcp reservation), or the address can change one day and no tablet finds it

## laptop, by hand (linux, or if setup.cmd won't do)

- [ ] install node 22, git, then pnpm: `npm install -g pnpm@10`
  - linux: get node from nodesource or the distro, not nvm, or systemd can't find it
- [ ] get the code and build it
  ```
  git clone https://github.com/khantminnyi/yoeyar-pos.git
  cd yoeyar-pos
  pnpm install --frozen-lockfile
  pnpm build
  ```
- [ ] start it once by hand (`scripts\open-shop.cmd` on windows, `bash scripts/start-shop.sh` on linux). first run makes `data/shop.db` with the easy logins above
- [ ] router: give the laptop a fixed ip (dhcp reservation for its mac address). write the ip on the laptop with a marker. plug it into the router with a cable if you can
- [ ] staff wifi and customer wifi are two different networks. anyone on the staff wifi can reach the login page and guess pins
- [ ] usb backup copy: make a folder on the stick, then put it in `.env.local` and restart the server
  ```
  SHOP_BACKUP_DIR=E:\yoeyar-backups
  SHOP_BACKUP_DIR=/media/shop/USB/yoeyar-backups
  ```
  for google drive, install Drive for desktop on the laptop, sign in, make a folder in My Drive and use that instead
  ```
  SHOP_BACKUP_DIR=G:\My Drive\yoeyar
  ```
  the copies in there have everyone's pin in them, so never share that folder. the `reports` folder inside has plain spreadsheets (days, weeks, months, dishes, stock) and that one is fine to share

  the owner screen says if it can't write there. on windows give the stick a fixed letter in disk management so it doesn't move

### the desktop icon, windows

`scripts\open-shop.cmd` puts a Yoe Yar icon on the desktop if there isn't one. clicking it starts the server if it's off and opens the browser logged in as the owner. delete the icon and it comes back next time the server starts.

anyone who can use this laptop can click it and be the owner, so put a windows password on it or keep it behind the counter. if it logs in by itself after a power cut (below), where the laptop sits is the only lock. it only works in a browser on the laptop itself, tablets still need the pin.

closing the small black server window closes the shop for every tablet.

### start on boot, windows

- [ ] first time node asks through the firewall, allow private networks. the shop wifi has to be set to private, not public, or the tablets can't reach it
- [ ] win+r, `shell:startup`, make a shortcut there to `scripts\start-shop.cmd`. set it to run minimised
- [ ] log in by itself after a power cut: settings > accounts > sign-in options, turn off "only allow windows hello sign-in", then win+r `netplwiz`, untick "users must enter a user name and password"
- [ ] never sleep, closing the lid does nothing, plugged in or on battery (power cuts). settings > power, or in an admin terminal:
  ```
  powercfg /change standby-timeout-ac 0
  powercfg /change standby-timeout-dc 0
  powercfg /change hibernate-timeout-ac 0
  powercfg /setacvalueindex SCHEME_CURRENT SUB_BUTTONS LIDACTION 0
  powercfg /setdcvalueindex SCHEME_CURRENT SUB_BUTTONS LIDACTION 0
  powercfg /setactive SCHEME_CURRENT
  ```
- [ ] windows update: set active hours to the shop's opening hours so it doesn't restart mid service
- [ ] if the bios has "power on after ac loss", turn it on

### start on boot, linux

- [ ] `/etc/systemd/system/yoeyar.service`, change `shop` to the real user and folder:
  ```
  [Unit]
  Description=yoeyar pos
  After=network-online.target
  Wants=network-online.target

  [Service]
  User=shop
  WorkingDirectory=/home/shop/yoeyar-pos
  ExecStart=/bin/bash /home/shop/yoeyar-pos/scripts/start-shop.sh
  Restart=always
  RestartSec=5

  [Install]
  WantedBy=multi-user.target
  ```
  then `sudo systemctl daemon-reload && sudo systemctl enable --now yoeyar`. check with `systemctl status yoeyar`
- [ ] never sleep: `sudo systemctl mask sleep.target suspend.target hibernate.target hybrid-sleep.target`
- [ ] lid does nothing: in `/etc/systemd/logind.conf` set `HandleLidSwitch=ignore` and `HandleLidSwitchExternalPower=ignore`, then reboot
- [ ] firewall (if ufw is on): `sudo ufw allow from 192.168.0.0/16 to any port 3000`

## each tablet

- [ ] on the staff wifi
- [ ] chrome, open `chrome://flags`, find "insecure origins treated as secure", put in `http://<laptop ip>:3000`, enable, relaunch. without this chrome treats the shop server as an unsafe site: the home screen icon opens a normal tab with the address bar, and the "can't reach the server" page doesn't work
- [ ] open `http://<laptop ip>:3000`. the number, not a name, or logins get refused
- [ ] chrome menu (three dots) > add to home screen > install. icon says ရိုးရာ and opens full screen
- [ ] screen timeout off while charging (developer options > stay awake) or the longest one there is
- [ ] say no if chrome asks about notifications, nothing uses them
- [ ] auto rotate on or off, the app works both ways

## updating

laptop set up with setup.cmd: the desktop icon checks github every time it's clicked. if main has a newer commit and no table is open, it closes the server, downloads the zip and runs its setup.cmd in its own window, then opens the shop again. a few minutes, mostly the build. no internet means it just opens what's there. with a table open it says so and waits for the next click. if the new build fails the old one comes back.

no usb, or an install from before the icon did this: in cmd on the laptop

```
cd /d %USERPROFILE%\Downloads && curl -L -o yoeyar.zip https://github.com/khantminnyi/yoeyar-pos/archive/refs/heads/main.zip && tar -xf yoeyar.zip && yoeyar-pos-main\setup.cmd
```

git checkout instead, stop the server first, the update script won't run while it's up.

- windows: close the server window, run `scripts\update-shop.cmd`, then click the desktop icon
- linux: `sudo systemctl stop yoeyar`, `bash scripts/update-shop.sh`, `sudo systemctl start yoeyar`

it does git pull, pnpm install, pnpm build. `data/` is never touched.

## going back to a backup

1. stop the server
2. `node scripts/restore.mjs data/backups/<file>` (or a file from the usb folder)
3. start the server

the database it replaces is kept next to it as `shop-before-restore-<time>.db`.

## when something's wrong

- server log is `data/server.log`. it starts again by itself 5 seconds after it stops
- tablets say they can't connect: is the laptop on, awake, on the same wifi, same ip?
