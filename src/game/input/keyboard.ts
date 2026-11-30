import type { Command } from "@/game/core/step";

export type KeyInput = Pick<
  KeyboardEvent,
  "code" | "repeat" | "ctrlKey" | "altKey" | "metaKey"
>;

// event.code names the physical key, so WASD stays in place on any keyboard layout.
const COMMANDS: Partial<Record<string, Command>> = {
  KeyW: "forward",
  KeyA: "turnLeft",
  KeyS: "turnAround",
  KeyD: "turnRight",
};

export function commandFor(event: KeyInput): Command | undefined {
  // One press is one move; holding a key is decided in M4.
  if (event.repeat) return undefined;
  // Leave browser shortcuts such as Ctrl+W alone.
  if (event.ctrlKey || event.altKey || event.metaKey) return undefined;
  return COMMANDS[event.code];
}

/** Calls onCommand for each key press that maps to a command. Returns a function that stops listening. */
export function listenForCommands(
  target: EventTarget,
  onCommand: (command: Command) => void,
): () => void {
  const onKeyDown = (event: Event) => {
    const command = commandFor(event as KeyboardEvent);
    if (command) onCommand(command);
  };
  target.addEventListener("keydown", onKeyDown);
  return () => target.removeEventListener("keydown", onKeyDown);
}
