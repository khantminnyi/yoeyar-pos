# plan

notes for myself so I don't redo the planning every time.

## what it is

order system for the tea house. waiters take orders on tablets, food counter and tea/drink counter get them, mark each item ready, waiter (or any waiter) carries it out. cashier/owner sees everything. it has to be faster than shouting and never lose a remark.

20 tables now, takeaway orders get made on the fly (ပါဆယ် 1, 2, 3...).

## setup in the shop

- one old laptop runs the server. next.js + sqlite (node's built in `node:sqlite`). plugged into the router with a cable if possible
- tablets open `http://<laptop ip>:3000` from a home screen icon (ရိုးရာ). laptop gets a fixed ip from the router. steps in docs/shop-setup.md
- staff wifi separate from customer wifi. not optional: anyone on the tablets' wifi can reach the login page and try pins
- internet going down doesn't matter, everything is on the shop wifi
- me from KL: tailscale for ssh. viewing from outside (me + parents): cloudflare tunnel + email login, needs a domain (~$10/yr), do this after stage 1 works
- outside the shop only the owner account works. staff accounts only on shop wifi
- updates: push to github, laptop pulls and restarts

## rules that matter

- every order line gets an id made on the tablet, so resending on bad wifi never doubles an order
- if a tablet can't reach the server it says so in red and keeps the order until it goes. never fake "sent"
- screens get live updates over SSE. on reconnect they reload everything
- cancelled stuff stays visible, struck through
- once sent, any cancel or "less" goes to the kitchen and they tap ok (or "already made", then it stays on the bill)
- kitchen marks ready per line. no "start cooking" step, too many taps in a rush
- no split bill, no discount. a wrong dish can come off the bill with a reason, the owner sees who did it
- anything that changes money after the fact (take off, reopen, change how it was paid, cancel at the till, float changed) goes in a log only the owner reads

## look

white panels on light grey-green, logo green for main buttons, 3px corners, icons on actions and statuses, no food icons. teal ready (was green, looked like the send button next to it), blue waiting, amber late, red cancelled, purple remarks, dark grey for "something went wrong" (offline, not sent, sold out). all burmese, noto sans myanmar 400/600/700, nothing under 13px, english digits. mockups were round 5.

## stages

1. order loop: login, table board, ordering (variations, remarks, rounds, change/cancel, move/merge, takeaway), kitchen screens (tickets / by item toggle, ready, cancel acks, sold out), ready list for waiters, menu editor. built
2. counter: bill, pay by cash, KBZPay, AYA Pay, Wave Pay (owner can add more), change given, close table, receipt print. built
3. owner: opening cash, cash in/out, close day with count and over/short, history and csv, bill log, backups. built. remote access still to do, on site
4. only if missed: reports etc

before the shop tries it: real menu in, pins changed, a morning of fake orders on the real tablets, staff read /guide
