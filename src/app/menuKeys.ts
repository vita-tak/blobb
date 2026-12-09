/**
 * The button that gets focus after `current`, `step` buttons on, going round at the ends.
 * With no button focused, going on starts at the first and going back at the last.
 */
export function nextFocus(
  current: number | undefined,
  count: number,
  step: 1 | -1,
): number {
  if (current === undefined) return step === 1 ? 0 : count - 1;
  return (current + step + count) % count;
}

export type MenuKeyInput = Pick<
  KeyboardEvent,
  "code" | "repeat" | "ctrlKey" | "altKey" | "metaKey"
>;
export type MenuAction = "previous" | "next" | "choose" | "close";

// event.code names the physical key, as in the game, so W, A, S and D stay in place.
const ACTIONS: Partial<Record<string, MenuAction>> = {
  ArrowUp: "previous",
  ArrowLeft: "previous",
  KeyW: "previous",
  KeyA: "previous",
  ArrowDown: "next",
  ArrowRight: "next",
  KeyS: "next",
  KeyD: "next",
  Enter: "choose",
  NumpadEnter: "choose",
  Space: "choose",
  Escape: "close",
};

export function menuActionFor(event: MenuKeyInput): MenuAction | undefined {
  // A key held into the pause repeats; one press is one step, as in the game.
  if (event.repeat) return undefined;
  // Leave browser shortcuts such as Ctrl+W alone.
  if (event.ctrlKey || event.altKey || event.metaKey) return undefined;
  return ACTIONS[event.code];
}

// The same places as in the game's keyboard listener: keys typed there belong to them.
const TYPING_TARGETS = ".lil-gui, input, textarea, select, [contenteditable]";

function isTypingInto(target: EventTarget | null): boolean {
  return (
    target !== null &&
    "closest" in target &&
    typeof target.closest === "function" &&
    target.closest(TYPING_TARGETS) !== null
  );
}

/**
 * Listens for menu keys while the menu is open. On the window, `capture` makes this run
 * before the game's own key listener, so a menu key never reaches the game: no camera
 * turn from an arrow, and no jump from the Space that chose Resume. It also keeps the page
 * from scrolling and stops the browser pressing a button a second time.
 * Returns a function that stops listening.
 */
export function listenToMenuKeys(
  target: EventTarget,
  onAction: (action: MenuAction) => void,
): () => void {
  const onKeyDown = (event: Event) => {
    if (isTypingInto(event.target)) return;
    const action = menuActionFor(event as KeyboardEvent);
    if (!action) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    onAction(action);
  };
  target.addEventListener("keydown", onKeyDown, { capture: true });
  return () =>
    target.removeEventListener("keydown", onKeyDown, { capture: true });
}
