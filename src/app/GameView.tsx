"use client";

import { useEffect, useRef } from "react";
import { createGame } from "@/game/createGame";

export function GameView() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const game = createGame(container);
    return () => game.dispose();
  }, []);

  return <div ref={containerRef} className="fixed inset-0" />;
}
