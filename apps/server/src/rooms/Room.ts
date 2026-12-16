import type { RoomDto, RoomPlayerDto, RoomStatus, SessionScore } from "../types/index.js";

export interface RoomPlayer {
  playerId: string;
  seat: number;
  displayName?: string;
  connected: boolean;
  reconnectToken: string;
  joinedAt: number;
  disconnectedAt?: number;
}

export interface RoomOptions {
  id: string;
  code: string;
  gameId: string;
  hostPlayerId: string;
  maxPlayers: number;
  minPlayers?: number;
  manualStart?: boolean;
  settings?: Record<string, unknown>;
}

export class Room {
  public readonly id: string;
  public readonly code: string;
  public readonly gameId: string;
  public readonly minPlayers: number;
  public maxPlayers: number;
  public readonly manualStart: boolean;
  public settings: Record<string, unknown>;
  public hostPlayerId: string;
  public status: RoomStatus;
  public readonly players = new Map<string, RoomPlayer>();
  public version: number;
  public readonly createdAt: number;
  public lastActivityAt: number;
  public gameState?: unknown;
  public sessionScore: SessionScore;
  public rematchReadyPlayerIds: string[];
  private _matchResultRecorded: boolean = false;

  constructor(options: RoomOptions) {
    this.id = options.id;
    this.code = options.code.toUpperCase();
    this.gameId = options.gameId;
    this.hostPlayerId = options.hostPlayerId;
    this.minPlayers = options.minPlayers ?? 2;
    this.maxPlayers = options.maxPlayers;
    this.manualStart = options.manualStart ?? false;
    this.settings = options.settings ? { ...options.settings } : {};
    this.status = "waiting";
    this.version = 1;
    this.createdAt = Date.now();
    this.lastActivityAt = this.createdAt;
    this.sessionScore = { wins: {}, draws: 0, matchesPlayed: 0 };
    this.rematchReadyPlayerIds = [];
  }

  public addPlayer(
    playerId: string,
    reconnectToken: string,
    displayName?: string
  ): RoomPlayer {
    if (this.players.has(playerId)) {
      const existing = this.players.get(playerId)!;
      existing.connected = true;
      existing.disconnectedAt = undefined;
      existing.reconnectToken = reconnectToken;
      if (displayName) existing.displayName = displayName;
      this.touch();
      return existing;
    }

    const assignedSeats = new Set(Array.from(this.players.values()).map((p) => p.seat));
    let nextSeat = 0;
    while (assignedSeats.has(nextSeat)) {
      nextSeat++;
    }

    const player: RoomPlayer = {
      playerId,
      seat: nextSeat,
      displayName,
      connected: true,
      reconnectToken,
      joinedAt: Date.now(),
    };

    this.players.set(playerId, player);
    this.touch();
    return player;
  }

  public removePlayer(playerId: string): boolean {
    const deleted = this.players.delete(playerId);
    if (deleted) {
      this.touch();

      // If host left, elect next oldest joined player (preferring connected)
      if (this.hostPlayerId === playerId && this.players.size > 0) {
        const sorted = Array.from(this.players.values()).sort((a, b) => a.joinedAt - b.joinedAt);
        const nextHost = sorted.find((p) => p.connected) ?? sorted[0];
        if (nextHost) {
          this.hostPlayerId = nextHost.playerId;
        }
      }
    }
    return deleted;
  }

  public markPlayerDisconnected(playerId: string): void {
    const player = this.players.get(playerId);
    if (player) {
      player.connected = false;
      player.disconnectedAt = Date.now();
      this.touch();
    }
  }

  public reconnectPlayer(playerId: string, newReconnectToken: string): boolean {
    const player = this.players.get(playerId);
    if (!player) {
      return false;
    }
    player.connected = true;
    player.disconnectedAt = undefined;
    player.reconnectToken = newReconnectToken;
    this.touch();
    return true;
  }

  public isFull(): boolean {
    return this.players.size >= this.maxPlayers;
  }

  public isEmpty(): boolean {
    return this.players.size === 0;
  }

  public hasConnectedPlayers(): boolean {
    for (const player of this.players.values()) {
      if (player.connected) return true;
    }
    return false;
  }

  public incrementVersion(): number {
    this.version++;
    this.lastActivityAt = Date.now();
    return this.version;
  }

  // ─── Session score & mutual rematch ──────────────────────────────────────

  /** Record a completed match result and update cumulative session score. */
  public recordMatchResult(winnerPlayerId: string | null): void {
    // Single-increment guard: a finished match must never be counted twice,
    // even if multiple game events arrive after game over.
    if (this._matchResultRecorded) {
      return;
    }
    this._matchResultRecorded = true;

    this.sessionScore.matchesPlayed += 1;
    if (winnerPlayerId) {
      this.sessionScore.wins[winnerPlayerId] =
        (this.sessionScore.wins[winnerPlayerId] ?? 0) + 1;
    } else {
      this.sessionScore.draws += 1;
    }
    this.rematchReadyPlayerIds = [];
    this.touch();
  }

  /** Reset the single-increment guard so a rematch can record a fresh match. */
  public resetMatchResultGuard(): void {
    this._matchResultRecorded = false;
  }

  /** Mark a player as ready for rematch. Returns true when all connected players are ready. */
  public requestRematch(playerId: string): boolean {
    if (!this.rematchReadyPlayerIds.includes(playerId)) {
      this.rematchReadyPlayerIds.push(playerId);
    }
    this.touch();
    return this.allPlayersReadyForRematch();
  }

  /** Clear rematch ready state (e.g. when a new match starts). */
  public clearRematchState(): void {
    this.rematchReadyPlayerIds = [];
    this.resetMatchResultGuard();
    this.touch();
  }

  /** Whether every connected player has requested a rematch. */
  public allPlayersReadyForRematch(): boolean {
    const connectedPlayerIds = Array.from(this.players.values())
      .filter((p) => p.connected)
      .map((p) => p.playerId);
    if (connectedPlayerIds.length === 0) return false;
    return connectedPlayerIds.every((id) => this.rematchReadyPlayerIds.includes(id));
  }

  // ───────────────────────────────────────────────────────────────────────

  public touch(): void {
    this.lastActivityAt = Date.now();
    this.version++;
  }

  public toDto(overrideGameState?: unknown): RoomDto {
    const playersDto: RoomPlayerDto[] = Array.from(this.players.values())
      .sort((a, b) => a.seat - b.seat)
      .map((p) => ({
        playerId: p.playerId,
        seat: p.seat,
        displayName: p.displayName,
        connected: p.connected,
        joinedAt: p.joinedAt,
        isHost: p.playerId === this.hostPlayerId,
      }));

    return {
      roomId: this.id,
      roomCode: this.code,
      gameId: this.gameId,
      status: this.status,
      hostPlayerId: this.hostPlayerId,
      players: playersDto,
      maxPlayers: this.maxPlayers,
      minPlayers: this.minPlayers,
      manualStart: this.manualStart,
      settings: Object.keys(this.settings).length > 0 ? { ...this.settings } : undefined,
      version: this.version,
      createdAt: this.createdAt,
      gameState: arguments.length > 0 ? overrideGameState : this.gameState,
      sessionScore: this.sessionScore,
      rematchReadyPlayerIds: this.rematchReadyPlayerIds,
    };
  }
}
