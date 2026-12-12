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

open http://localhost:3000. first run makes `data/shop.db` with a sample menu, 20 tables and some test staff (pins are in `src/lib/seed.ts`, change them before using it for real).

on the shop laptop use `pnpm build` then `pnpm start`, and point the tablets at the laptop's ip.

```
pnpm test        # order rules
pnpm lint
```

## where things are

- `src/lib/shop.ts` all the rules: sending rounds, ready, served, cancel requests, move/merge, takeaway numbers
- `src/lib/views.ts` what each screen reads
- `src/app/api/act` every write goes through here, `api/live` is the SSE stream
- `src/app/(app)/tables` table board, `tab/[id]` taking an order, `kitchen` the counters

plan and decisions are in `docs/plan.md`.
