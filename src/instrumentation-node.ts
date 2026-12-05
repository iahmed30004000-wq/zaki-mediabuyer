import { startOverlay } from "./server/connections";

/** Never able to stop the server from starting: without the overlay the environment alone keeps working. */
export async function startConnections(): Promise<void> {
  try {
    await startOverlay();
  } catch {
    // the environment alone keeps working
  }
}

void startConnections();

// D194: a 30-second reading of the process (event-loop delay · memory · the database) — a log line only when something is off
void import("./server/runtime-watch").then((m) => m.startRuntimeWatch()).catch(() => undefined);
