/**
 * A tiny finite-state machine for the game flow (same kernel as instant-cave).
 *
 * States are registered by key and reference each other by key (never by
 * importing the concrete classes), so there are no circular deps. Each state
 * owns its own subscriptions + timers: it wires them up in `enter()` and tears
 * them down in `exit()`. A transition is `current.exit()` → `next.enter()`.
 *
 * Branch logic lives inside the states (they call `fsm.go(...)` based on the
 * shared GameContext); Game.ts only registers the states and starts the flow.
 */

/** Every state key in the slot flow. */
export const S = {
  Boot: "boot",
  Idle: "idle",
  Spin: "spin",
  BonusIntro: "bonusIntro",
  FreeSpins: "freeSpins",
  BonusOutro: "bonusOutro",
} as const;

export type StateKey = (typeof S)[keyof typeof S];

export interface State {
  /** Called when the machine enters this state. May run async (it isn't awaited). */
  enter(params?: unknown): void | Promise<void>;
  /** Called when leaving this state — clear timers, unsubscribe, hide UI. */
  exit(): void;
}

export class StateMachine {
  private states = new Map<StateKey, State>();
  private current: State | null = null;
  private currentKey: StateKey | null = null;

  register(key: StateKey, state: State): void {
    this.states.set(key, state);
  }

  /** Transition to `key`, passing optional params to its `enter()`. */
  go(key: StateKey, params?: unknown): void {
    const next = this.states.get(key);
    if (!next) throw new Error(`StateMachine: unknown state "${key}"`);
    this.current?.exit();
    // `current` is assigned BEFORE enter() so a state that synchronously
    // transitions from inside its own enter() still tears down correctly.
    this.current = next;
    this.currentKey = key;
    void next.enter(params);
  }

  /** The key of the active state (null before the first `go`). */
  get activeKey(): StateKey | null {
    return this.currentKey;
  }
}
