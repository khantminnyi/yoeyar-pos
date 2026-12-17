export async function register() {
  // node:sqlite has no business in the edge bundle
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { db } = await import("./lib/db");
  const { startBackups } = await import("./lib/backup");
  startBackups(db());
}
