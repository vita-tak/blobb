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

// Keys typed into the tuning panel or a text field must not move the ball.
const TYPING_TARGETS = ".lil-gui, input, textarea, select, [contenteditable]";

function isTypingInto(target: EventTarget | null): boolean {
  return (
    target !== null &&
    "closest" in target &&
    typeof target.closest === "function" &&
    target.closest(TYPING_TARGETS) !== null
  );
}

export type KeyHandlers = {
  press(command: Command): void;
  release(command: Command): void;
  releaseAll(): void;
};

/** Reports presses and releases of keys that map to a command. Returns a function that stops listening. */
export function listenToKeyboard(
  target: EventTarget,
  handlers: KeyHandlers,
): () => void {
  const onKeyDown = (event: Event) => {
    if (isTypingInto(event.target)) return;
    const command = commandFor(event as KeyboardEvent);
    if (command) handlers.press(command);
  };
  // A release is always reported, even with a modifier held, so no key gets stuck.
  const onKeyUp = (event: Event) => {
    const command = COMMANDS[(event as KeyboardEvent).code];
    if (command) handlers.release(command);
  };
  // Key releases are not reported while the window is out of focus.
  const onBlur = () => handlers.releaseAll();
  target.addEventListener("keydown", onKeyDown);
  target.addEventListener("keyup", onKeyUp);
  target.addEventListener("blur", onBlur);
  return () => {
    target.removeEventListener("keydown", onKeyDown);
    target.removeEventListener("keyup", onKeyUp);
    target.removeEventListener("blur", onBlur);
  };
}
