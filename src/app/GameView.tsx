"use client";

import { useEffect, useRef, useState } from "react";
import { createGame } from "@/game/createGame";

export function GameView() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [keys, setKeys] = useState({ collected: 0, total: 0 });
  const [worldComplete, setWorldComplete] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const game = createGame(container, {
      onKeysChange: (collected, total) => setKeys({ collected, total }),
      onWorldComplete: () => setWorldComplete(true),
    });
    return () => game.dispose();
  }, []);

  return (
    <>
      <div ref={containerRef} className="fixed inset-0" />
      {/* Overlays never take clicks or focus from the game. */}
      <div className="pointer-events-none fixed top-4 left-4 rounded-md bg-black/40 px-3 py-1.5 font-mono text-lg text-white">
        Keys {keys.collected}/{keys.total}
      </div>
      {worldComplete ? (
        <div className="pointer-events-none fixed inset-0 flex items-center justify-center">
          <p className="rounded-lg bg-black/50 px-8 py-4 text-4xl font-semibold text-white">
            World complete
          </p>
        </div>
      ) : null}
    </>
  );
}
