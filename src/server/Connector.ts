/**
 * Connector — thin fetch wrapper over the engine's /init and /spin endpoints.
 * Promise-based and it REJECTS on any failure (bad HTTP status or network
 * error) so flow states can catch, roll back optimistic UI and recover —
 * never a silent hang.
 *
 * Engine URL resolution: `?engine=` override > localhost when the client itself
 * is served from localhost > the deployed engine.
 */
import type { InitResponse, SpinResponse } from "./types";

const PROD_ENGINE_URL = "https://slot-backend-190897502095.us-central1.run.app";
const LOCAL_ENGINE_URL = "http://localhost:3000";
const DEFAULT_GAME_ID = "gannicus";

export class Connector {
  readonly gameId: string;
  readonly playerId: string;
  readonly baseUrl: string;

  constructor() {
    const params = new URLSearchParams(window.location.search);
    this.gameId = params.get("gameId") || DEFAULT_GAME_ID;
    this.playerId = params.get("playerId") || "player23";
    const servedLocally = ["localhost", "127.0.0.1"].includes(window.location.hostname);
    this.baseUrl = params.get("engine") || (servedLocally ? LOCAL_ENGINE_URL : PROD_ENGINE_URL);
  }

  private async post<T>(path: string, body: unknown): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`${path} failed (${res.status}): ${await res.text()}`);
    return (await res.json()) as T;
  }

  init(): Promise<InitResponse> {
    return this.post<InitResponse>("/init", { gameId: this.gameId, playerId: this.playerId });
  }

  /** `rig` selects a predefined outcome from /init's `rigData` (dev cheats). */
  spin(bet: number, rig?: string | null): Promise<SpinResponse> {
    return this.post<SpinResponse>("/spin", {
      gameId: this.gameId,
      playerId: this.playerId,
      bet,
      ...(rig ? { rig } : {}),
    });
  }
}
