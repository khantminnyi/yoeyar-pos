# plan

notes for myself so I don't redo the planning every time.

## what it is

order system for the tea house. waiters take orders on tablets, food counter and tea/drink counter get them, mark each item ready, waiter (or any waiter) carries it out. cashier/owner sees everything. it has to be faster than shouting and never lose a remark.

20 tables now, takeaway orders get made on the fly (ပါဆယ် 1, 2, 3...).

## setup in the shop

- one old laptop runs the server. next.js + sqlite (node's built in `node:sqlite`). plugged into the router with a cable if possible
- tablets open `http://<laptop ip>` from a home screen shortcut. laptop gets a fixed ip from the router
- staff wifi separate from customer wifi if the router can do it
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
- no split bill, no discount

## look

white panels on light grey-green, logo green for main buttons, 3px corners, icons on actions and statuses, no food icons. green ready (bluer than the logo green), blue waiting, amber late, red cancelled, purple remarks, dark grey for "something went wrong" (offline, not sent, sold out). all burmese, noto sans myanmar 400/600/700, nothing under 13px, english digits. mockups were round 5.

## stages

1. order loop: login, table board, ordering (variations, remarks, rounds, change/cancel, move/merge, takeaway), kitchen screens (tickets / by item toggle, ready, cancel acks, sold out), ready list for waiters, menu editor. counter can just close a table
2. counter: bill, cash or kbzpay, close table, receipt
3. owner: open/close day, drawer count, daily totals, remote access
4. only if missed: reports etc
