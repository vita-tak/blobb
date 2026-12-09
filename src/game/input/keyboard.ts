import type { Command } from "@/game/core/step";
import type { LookKey } from "./controls";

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
  Space: "jump",
};

const LOOK_KEYS: Partial<Record<string, LookKey>> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
};

export function commandFor(event: KeyInput): Command | undefined {
  // One press is one move. Holding W is handled by the controls, which know how long it
  // has been down, so the browser's repeated presses would only add extra moves.
  if (event.repeat) return undefined;
  // Leave browser shortcuts such as Ctrl+W alone.
  if (hasModifier(event)) return undefined;
  return COMMANDS[event.code];
}

function hasModifier(event: KeyInput): boolean {
  return event.ctrlKey || event.altKey || event.metaKey;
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
  pressLook(key: LookKey): void;
  releaseLook(key: LookKey): void;
  /** Esc: pauses the game, or resumes it. */
  togglePause(): void;
};

/** Reports presses and releases of game keys. Returns a function that stops listening. */
export function listenToKeyboard(
  target: EventTarget,
  handlers: KeyHandlers,
): () => void {
  const onKeyDown = (event: Event) => {
    if (isTypingInto(event.target)) return;
    const keyEvent = event as KeyboardEvent;
    const lookKey = LOOK_KEYS[keyEvent.code];
    if (lookKey) {
      // Arrow keys would otherwise scroll the page.
      event.preventDefault();
      // A repeat from a held arrow must not start looking again after a move stopped it.
      if (!keyEvent.repeat) handlers.pressLook(lookKey);
      return;
    }
    if (keyEvent.code === "Escape") {
      if (!keyEvent.repeat && !hasModifier(keyEvent)) handlers.togglePause();
      return;
    }
    // Space would otherwise scroll the page.
    if (keyEvent.code === "Space") event.preventDefault();
    const command = commandFor(keyEvent);
    if (command) handlers.press(command);
  };
  // A release is always reported, even with a modifier held, so no key gets stuck.
  const onKeyUp = (event: Event) => {
    const { code } = event as KeyboardEvent;
    const command = COMMANDS[code];
    if (command) handlers.release(command);
    const lookKey = LOOK_KEYS[code];
    if (lookKey) handlers.releaseLook(lookKey);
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
