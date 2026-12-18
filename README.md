# yoeyar-pos

order system for my parents' tea house, ရိုးရာ (Yoe Yar). waiters order on android tablets, the food counter and the tea counter get it straight away and tap each item when it's ready, waiters see what's ready to carry out.

runs on one laptop in the shop. tablets just open it in chrome over the shop wifi, so it keeps working when the internet is down.

next.js + sqlite (the one built into node, no extra db). live updates over SSE.

## running it

needs node 22.

```
pnpm install
pnpm dev
```

open http://localhost:3000. first run makes `data/shop.db` with a sample menu, 20 tables and some demo staff. in dev the pins are easy ones from `src/lib/seed.ts`. in production they are random, printed once in the server console and saved in `data/first-pins.txt`. change them in the owner screen, then delete that file.

on the shop laptop use `pnpm build` then `pnpm start`, and point the tablets at the laptop's ip address. use the number, not a name, or staff logins get refused.

setting up the shop laptop and tablets, start on boot, updating: `docs/shop-setup.md`.

the demo staff and the demo menu are only there so the screens aren't empty. replace them before opening. the owner screen has a button to clear the menu while there are no orders yet, or load a whole menu from a text file (format at the top of the script):

```
node scripts/menu.mjs menu.txt --check   # see what it understood
node scripts/menu.mjs menu.txt           # put it in data/shop.db
```

backups go to `data/backups` every few hours and on demand from the owner screen. set `SHOP_BACKUP_DIR` in `.env.local` for a second copy on a usb stick. to go back to one, stop the app and run `node scripts/restore.mjs data/backups/<file>`.

keep the customer wifi apart from the staff wifi. staff guide for each job is at `/guide` once logged in.

```
pnpm test        # order rules
pnpm lint
```

## where things are

- `src/lib/shop.ts` all the rules: sending rounds, ready, served, cancel requests, move/merge, takeaway numbers
- `src/lib/views.ts` what each screen reads
- `src/app/api/act` every write goes through here, `api/live` is the SSE stream
- `src/app/(app)/tables` table board, `tab/[id]` taking an order and paying, `kitchen` the counters
- `src/app/(app)/days` cash drawer and closing the day, `paid` today's bills, `admin` owner settings
- `src/lib/days.ts` money for a day or range, `backup.ts` backups

plan and decisions are in `docs/plan.md`.
