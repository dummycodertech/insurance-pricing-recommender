import { useCallback, useState, type PointerEvent } from "react";

// >>> E7 Spotlight hover hook
// Hovering or focusing one item highlights it (and optional group track)
// while dimming all others to 30% opacity. Works with keyboard focus and
// toggles on touch tap.

export interface SpotlightState {
  activeId: string | null;
  activeGroup: string | null;
  setActive: (id: string | null, group?: string | null) => void;
  toggle: (id: string, group?: string | null) => void;
  clear: () => void;
  isDimmed: (id: string, group?: string) => boolean;
  isHighlighted: (id: string) => boolean;
  bindHandlers: (id: string, group?: string) => {
    onPointerEnter: (e: PointerEvent) => void;
    onPointerLeave: (e: PointerEvent) => void;
    onFocus: () => void;
    onBlur: () => void;
  };
}

export function useSpotlight(): SpotlightState {
  const [active, setActiveState] = useState<{ id: string | null; group: string | null }>({
    id: null,
    group: null,
  });

  const setActive = useCallback((id: string | null, group: string | null = null) => {
    setActiveState({ id, group });
  }, []);

  const toggle = useCallback((id: string, group: string | null = null) => {
    setActiveState((prev) => (prev.id === id ? { id: null, group: null } : { id, group }));
  }, []);

  const clear = useCallback(() => {
    setActiveState({ id: null, group: null });
  }, []);

  const isDimmed = useCallback(
    (id: string, group?: string) => {
      if (!active.id) return false;
      if (active.id === id) return false;
      if (group && active.group && group === active.group) return false;
      return true;
    },
    [active],
  );

  const isHighlighted = useCallback(
    (id: string) => active.id === id,
    [active.id],
  );

  const bindHandlers = useCallback(
    (id: string, group?: string) => ({
      onPointerEnter: (e: PointerEvent) => {
        if (e.pointerType === "mouse" || e.pointerType === "pen") {
          setActiveState({ id, group: group ?? null });
        }
      },
      onPointerLeave: (e: PointerEvent) => {
        if (e.pointerType === "mouse" || e.pointerType === "pen") {
          setActiveState({ id: null, group: null });
        }
      },
      onFocus: () => setActiveState({ id, group: group ?? null }),
      onBlur: () => setActiveState({ id: null, group: null }),
    }),
    [],
  );

  return {
    activeId: active.id,
    activeGroup: active.group,
    setActive,
    toggle,
    clear,
    isDimmed,
    isHighlighted,
    bindHandlers,
  };
}
