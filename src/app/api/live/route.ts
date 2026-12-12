import { me } from "@/lib/auth";
import { onChange, version } from "@/lib/bus";

export async function GET(req: Request) {
  if (!(await me())) return new Response("no", { status: 401 });

  const enc = new TextEncoder();
  let stop = () => {};
  const stream = new ReadableStream({
    start(ctrl) {
      const send = (v: number) => ctrl.enqueue(enc.encode(`data: ${v}\n\n`));
      send(version());
      const off = onChange(send);
      // comment lines keep the connection from being dropped as idle
      const ping = setInterval(() => ctrl.enqueue(enc.encode(": ping\n\n")), 15_000);
      stop = () => {
        off();
        clearInterval(ping);
      };
      req.signal.addEventListener("abort", () => {
        stop();
        try {
          ctrl.close();
        } catch {
          // already closed by the client going away, nothing to do
        }
      });
    },
    cancel() {
      stop();
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
    },
  });
}
