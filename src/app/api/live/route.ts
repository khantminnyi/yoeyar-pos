import { me } from "@/lib/auth";
import { onChange, version } from "@/lib/bus";

export async function GET(req: Request) {
  if (!(await me())) return new Response("no", { status: 401 });

  const enc = new TextEncoder();
  let stop = () => {};
  const stream = new ReadableStream({
    start(ctrl) {
      let done = false;
      const write = (chunk: string) => {
        try {
          ctrl.enqueue(enc.encode(chunk));
        } catch {
          // the stream is already closed under us, so this listener is dead weight
          stop();
        }
      };
      const off = onChange((v) => write(`data: ${v}\n\n`));
      // a real event, unlike a comment line the page can see it. two missed and the tablet calls it offline
      const beat = setInterval(() => write("event: beat\ndata: 1\n\n"), 10_000);
      stop = () => {
        if (done) return;
        done = true;
        off();
        clearInterval(beat);
        try {
          ctrl.close();
        } catch {
          // already closed by the client going away, nothing to do
        }
      };
      write(`data: ${version()}\n\n`);
      if (req.signal.aborted) stop();
      else req.signal.addEventListener("abort", stop, { once: true });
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
