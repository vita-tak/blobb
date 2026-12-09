"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { createGame, type Game } from "@/game/createGame";
import { listenToMenuKeys, nextFocus } from "./menuKeys";

export function GameView() {
  const containerRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Game | null>(null);
  const [keys, setKeys] = useState({ collected: 0, total: 0 });
  const [paused, setPaused] = useState(false);
  const [completed, setCompleted] = useState<{ lastInWorld: boolean } | null>(
    null,
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const game = createGame(container, {
      onKeysChange: (collected, total) => setKeys({ collected, total }),
      onLevelComplete: (lastInWorld) => setCompleted({ lastInWorld }),
      onPauseChange: setPaused,
    });
    gameRef.current = game;
    return () => {
      gameRef.current = null;
      game.dispose();
    };
  }, []);

  function restart() {
    setCompleted(null);
    gameRef.current?.restart();
  }

  return (
    <>
      <div ref={containerRef} className="fixed inset-0" />
      <KeyRow collected={keys.collected} total={keys.total} />
      {completed && !paused ? (
        <CompletedCard lastInWorld={completed.lastInWorld} />
      ) : null}
      {paused ? (
        <PauseMenu
          onResume={() => gameRef.current?.resume()}
          onRestart={restart}
        />
      ) : null}
    </>
  );
}

const KEY_ICON = (
  <svg
    viewBox="0 0 24 24"
    className="size-7"
    fill="none"
    stroke="currentColor"
    strokeWidth={2.2}
    strokeLinecap="round"
    aria-hidden
  >
    <circle cx="7" cy="12" r="4" />
    <path d="M11 12h10M17 12v4M20.5 12v3" />
  </svg>
);

/** One icon per key in the level, lit when taken. Shows nothing in a level without keys. */
function KeyRow({ collected, total }: { collected: number; total: number }) {
  if (total === 0) return null;
  return (
    // Overlays other than the pause menu never take clicks or focus from the game.
    <div
      role="img"
      aria-label={`Keys ${collected} of ${total}`}
      className="pointer-events-none fixed top-4 left-4 flex gap-1.5 rounded-lg bg-black/40 px-3 py-2"
    >
      {Array.from({ length: total }, (_, i) =>
        i < collected ? (
          // The pulse plays each time the class is added, so also after a restart.
          <div
            key={i}
            className="animate-key-taken text-amber-300 drop-shadow-[0_0_6px_rgba(252,211,77,0.7)]"
          >
            {KEY_ICON}
          </div>
        ) : (
          <div key={i} className="text-white/35">
            {KEY_ICON}
          </div>
        ),
      )}
    </div>
  );
}

function CompletedCard({ lastInWorld }: { lastInWorld: boolean }) {
  return (
    <div className="pointer-events-none fixed inset-0 flex items-center justify-center">
      <div className="rounded-xl bg-black/50 px-10 py-6 text-center text-white">
        <p className="text-4xl font-semibold">Level complete</p>
        {lastInWorld ? (
          <p className="mt-2 text-xl text-amber-200">World complete</p>
        ) : null}
        <p className="mt-5 text-sm text-white/60">Esc for pause menu</p>
      </div>
    </div>
  );
}

// Unfocused buttons stay quiet; the focused one glows in the colours of a twilight sky,
// from a warm horizon to violet, so it is always clear which one Enter or Space chooses.
const MENU_BUTTON =
  "rounded-lg px-4 py-2.5 text-lg font-medium text-violet-100 outline-none transition bg-white/10 hover:bg-white/15 focus:bg-linear-to-r focus:from-amber-200 focus:via-rose-300 focus:to-violet-300 focus:text-indigo-950 focus:ring-2 focus:ring-amber-100/80 focus:shadow-[0_0_20px_rgba(251,191,36,0.45)]";

/**
 * Resume and Restart level. Arrows and W, A, S, D move the focus round the buttons, Enter
 * and Space choose the focused one, and Esc resumes. None of these keys reach the game.
 */
function PauseMenu({
  onResume,
  onRestart,
}: {
  onResume: () => void;
  onRestart: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const resume = useEffectEvent(onResume);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    return listenToMenuKeys(window, (action) => {
      if (action === "close") {
        resume();
        return;
      }
      const buttons = [...dialog.querySelectorAll("button")];
      const focused = buttons.findIndex((b) => b === document.activeElement);
      const current = focused === -1 ? undefined : focused;
      if (action === "choose") {
        // With no button focused, for example after a click beside the menu, nothing is chosen.
        if (current !== undefined) buttons[current].click();
      } else {
        const step = action === "next" ? 1 : -1;
        buttons[nextFocus(current, buttons.length, step)].focus();
      }
    });
  }, []);

  return (
    <div className="fixed inset-0 flex items-center justify-center bg-indigo-950/40">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pause-title"
        className="flex w-72 flex-col gap-3 rounded-2xl border border-violet-300/20 bg-linear-to-b from-indigo-950/90 to-violet-950/90 p-6 text-violet-50 shadow-2xl shadow-violet-950/60"
      >
        <h2
          id="pause-title"
          className="mb-2 text-center text-3xl font-semibold"
        >
          Paused
        </h2>
        {/* Resume has focus when the menu opens. The menu closes when a button is chosen,
            so the focused button is gone before the game takes keys again. */}
        <button
          type="button"
          autoFocus
          onClick={onResume}
          className={MENU_BUTTON}
        >
          Resume
        </button>
        <button type="button" onClick={onRestart} className={MENU_BUTTON}>
          Restart level
        </button>
        <p className="mt-1 text-center text-sm text-violet-200/60">
          Esc to resume
        </p>
      </div>
    </div>
  );
}
