export type ChatStreamEvent =
  | { type: "status"; message: string }
  | { type: "reasoning"; text: string }
  | {
      type: "tool";
      id?: string;
      name: string;
      status: "start" | "end";
      label: string;
    }
  | { type: "text"; text: string }
  | { type: "activity"; activity: unknown }
  | { type: "done"; payload: unknown }
  | { type: "error"; error: string };

export function parseSseChunk(buffer: string): {
  events: ChatStreamEvent[];
  rest: string;
} {
  const events: ChatStreamEvent[] = [];
  const parts = buffer.split("\n\n");
  const rest = parts.pop() ?? "";

  for (const part of parts) {
    const lines = part.split(/\r?\n/);
    let data = "";
    for (const line of lines) {
      if (line.startsWith("data:")) {
        data += line.slice(5).trimStart();
      }
    }
    if (!data) continue;
    try {
      events.push(JSON.parse(data) as ChatStreamEvent);
    } catch {
      // Ignore malformed keep-alive or partial frames.
    }
  }

  return { events, rest };
}
