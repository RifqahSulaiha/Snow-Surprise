import { HeroId } from './characters';

export interface RemotePlayerSnapshot {
  id: string;
  name: string;
  heroId: HeroId;
  isHost: boolean;
  speaking: boolean;
  state: {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    yaw: number;
    anim: string;
    speaking?: boolean;
    heroId: HeroId;
  } | null;
}

export interface RoomWorldState {
  activatedSwitches: string[];
  brokenTargets: string[];
  disabledTurrets: string[];
  collectedItems: string[];
  openedSurprises: string[];
  lockedBlocks: string[];
  bossHits: number;
}

export interface RoomSnapshot {
  code: string;
  hostId: string;
  maxMembers: number;
  levelId: number;
  maxUnlockedLevel: number;
  status: 'waiting' | 'playing';
  runNonce: number;
  members: RemotePlayerSnapshot[];
  worldState: RoomWorldState;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  heroId: HeroId;
  text: string;
  timestamp: number;
  system?: boolean;
}

export interface RemoteShotEvent {
  playerId: string;
  heroId: HeroId;
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
}

export interface LevelRestartEvent {
  levelId: number;
  runNonce: number;
  victimId: string;
  victimName: string;
  cause: string;
  deathKind: string;
}

export interface WorldEventMessage {
  senderId: string;
  kind: 'switch' | 'target' | 'turret' | 'collectible' | 'surprise' | 'block' | 'bossHit';
  id: string;
  value?: number;
}

export interface MultiplayerCallbacks {
  onRoomUpdate?: (room: RoomSnapshot | null, selfId: string | null) => void;
  onRoomStarted?: (room: RoomSnapshot, levelId: number, runNonce: number) => void;
  onRoomError?: (message: string) => void;
  onChatMessage?: (msg: ChatMessage) => void;
  onChatHistory?: (msgs: ChatMessage[]) => void;
  onPlayerState?: (playerId: string, name: string, state: NonNullable<RemotePlayerSnapshot['state']>) => void;
  onPlayerShoot?: (evt: RemoteShotEvent) => void;
  onWorldEvent?: (evt: WorldEventMessage) => void;
  onLevelRestart?: (evt: LevelRestartEvent) => void;
  onLevelComplete?: (levelId: number) => void;
  onConnectionChange?: (connected: boolean) => void;
  onMicStateChange?: (enabled: boolean, muted: boolean, speaking: boolean, error: string | null) => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private intentionalClose = false;
  private selfId: string | null = null;
  private sessionToken: string | null = null;
  private room: RoomSnapshot | null = null;
  private callbacks: MultiplayerCallbacks = {};

  // Real WebRTC Voice Chat state
  private localStream: MediaStream | null = null;
  private peers = new Map<string, RTCPeerConnection>();
  private audioEls = new Map<string, HTMLAudioElement>();
  private micEnabled = false;
  private micMuted = false;
  private speaking = false;
  private micError: string | null = null;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private speakTimer: number | null = null;

  public setCallbacks(cbs: MultiplayerCallbacks): void {
    this.callbacks = cbs;
  }

  public getSelfId(): string | null {
    return this.selfId;
  }

  public getRoom(): RoomSnapshot | null {
    return this.room;
  }

  public getSessionToken(): string | null {
    return this.sessionToken;
  }

  public isConnected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  public isSpeaking(): boolean {
    return this.speaking && this.micEnabled && !this.micMuted;
  }

  public connect(): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.intentionalClose = false;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.callbacks.onConnectionChange?.(true);
    };

    ws.onmessage = (event) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(event.data));
      } catch {
        return;
      }
      this.handleMessage(msg);
    };

    ws.onclose = () => {
      this.callbacks.onConnectionChange?.(false);
      this.ws = null;
      if (!this.intentionalClose) {
        this.reconnectTimer = window.setTimeout(() => this.connect(), 2000);
      }
    };

    ws.onerror = () => {
      ws.close();
    };
  }

  private send(payload: Record<string, unknown>): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  private handleMessage(msg: Record<string, unknown>): void {
    const type = String(msg.type || '');
    switch (type) {
      case 'connected':
        this.selfId = String(msg.clientId || '');
        this.sessionToken = typeof msg.sessionToken === 'string' ? msg.sessionToken : null;
        break;
      case 'room:joined': {
        this.selfId = String(msg.clientId || this.selfId || '');
        const room = msg.room as RoomSnapshot;
        this.room = room;
        this.callbacks.onRoomUpdate?.(room, this.selfId);
        if (Array.isArray(msg.chat)) {
          this.callbacks.onChatHistory?.(msg.chat as ChatMessage[]);
        }
        if (this.micEnabled) {
          this.ensurePeerConnections();
        }
        break;
      }
      case 'room:updated': {
        const room = msg.room as RoomSnapshot;
        this.room = room;
        if (typeof msg.leftId === 'string') {
          this.closePeer(msg.leftId);
        }
        this.callbacks.onRoomUpdate?.(room, this.selfId);
        if (this.micEnabled && typeof msg.joinedId === 'string' && msg.joinedId !== this.selfId) {
          this.initiateCall(msg.joinedId);
        }
        break;
      }
      case 'room:started': {
        const room = msg.room as RoomSnapshot;
        this.room = room;
        this.callbacks.onRoomUpdate?.(room, this.selfId);
        this.callbacks.onRoomStarted?.(
          room,
          Number(msg.levelId || room.levelId),
          Number(msg.runNonce || room.runNonce)
        );
        if (this.micEnabled) {
          this.ensurePeerConnections();
        }
        break;
      }
      case 'room:left':
        this.room = null;
        this.closeAllPeers();
        this.callbacks.onRoomUpdate?.(null, this.selfId);
        break;
      case 'room:error':
        this.callbacks.onRoomError?.(String(msg.message || 'Room action failed.'));
        break;
      case 'chat:message':
        this.callbacks.onChatMessage?.(msg.message as ChatMessage);
        break;
      case 'player:state':
        this.callbacks.onPlayerState?.(
          String(msg.playerId),
          String(msg.name || 'Player'),
          msg.state as NonNullable<RemotePlayerSnapshot['state']>
        );
        break;
      case 'player:shoot':
        this.callbacks.onPlayerShoot?.(msg as unknown as RemoteShotEvent);
        break;
      case 'world:event':
        this.callbacks.onWorldEvent?.(msg as unknown as WorldEventMessage);
        break;
      case 'level:restart':
        this.callbacks.onLevelRestart?.(msg as unknown as LevelRestartEvent);
        break;
      case 'level:complete':
        this.callbacks.onLevelComplete?.(Number(msg.levelId));
        break;
      case 'rtc:signal':
        this.handleRtcSignal(
          String(msg.fromId || ''),
          String(msg.signalType || ''),
          msg.data
        );
        break;
    }
  }

  public createRoom(params: {
    name: string;
    heroId: HeroId;
    maxMembers: number;
    levelId: number;
    roomCode?: string;
  }): void {
    this.connect();
    const run = () => this.send({ type: 'room:create', ...params });
    if (this.isConnected()) run();
    else window.setTimeout(run, 350);
  }

  public joinRoom(params: { roomCode: string; name: string; heroId: HeroId }): void {
    this.connect();
    const run = () => this.send({ type: 'room:join', ...params });
    if (this.isConnected()) run();
    else window.setTimeout(run, 350);
  }

  public leaveRoom(): void {
    this.send({ type: 'room:leave' });
    this.room = null;
    this.closeAllPeers();
    this.callbacks.onRoomUpdate?.(null, this.selfId);
  }

  public startRoom(levelId?: number): void {
    this.send({ type: 'room:start', levelId });
  }

  public setRoomLevel(levelId: number): void {
    this.send({ type: 'room:setLevel', levelId });
  }

  public updateHero(heroId: HeroId): void {
    this.send({ type: 'player:hero', heroId });
  }

  public sendChat(text: string): void {
    this.send({ type: 'chat:send', text });
  }

  public sendPlayerState(state: NonNullable<RemotePlayerSnapshot['state']>): void {
    if (!this.room) return;
    this.send({
      type: 'player:state',
      ...state,
      speaking: this.isSpeaking(),
    });
  }

  public sendShoot(shot: Omit<RemoteShotEvent, 'playerId'>): void {
    if (!this.room) return;
    this.send({ type: 'player:shoot', ...shot });
  }

  public sendWorldEvent(kind: WorldEventMessage['kind'], id: string, value?: number): void {
    if (!this.room) return;
    this.send({ type: 'world:event', kind, id, value });
  }

  public sendPlayerDied(cause: string, deathKind: string): void {
    if (!this.room) return;
    this.send({ type: 'player:died', cause, deathKind });
  }

  public sendLevelComplete(levelId: number): void {
    if (!this.room) return;
    this.send({ type: 'level:complete', levelId });
  }

  // ===================== REAL MICROPHONE / WEBRTC VOICE CHAT =====================

  public async enableMic(): Promise<void> {
    this.resumeAudioPlayback();
    if (this.micEnabled) {
      this.toggleMute();
      return;
    }
    this.micError = null;
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Microphone access is not supported in this browser.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      this.localStream = stream;
      this.micEnabled = true;
      this.micMuted = false;
      this.startSpeakingMonitor(stream);
      this.emitMicState();
      // Always attach our new audio track & renegotiate with EVERY room member so both sides can hear & reply!
      this.ensurePeerConnections(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Microphone permission denied.';
      this.micError = msg;
      this.micEnabled = false;
      this.emitMicState();
    }
  }

  public resumeAudioPlayback(): void {
    this.audioCtx?.resume().catch(() => {});
    this.audioEls.forEach((audio) => {
      audio.muted = false;
      audio.volume = 1.0;
      audio.play().catch(() => {});
    });
  }

  public toggleMute(): void {
    if (!this.micEnabled || !this.localStream) return;
    this.micMuted = !this.micMuted;
    this.localStream.getAudioTracks().forEach((track) => {
      track.enabled = !this.micMuted;
    });
    if (this.micMuted) this.speaking = false;
    this.emitMicState();
  }

  public disableMic(): void {
    if (this.speakTimer !== null) {
      window.clearInterval(this.speakTimer);
      this.speakTimer = null;
    }
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
      this.analyser = null;
    }
    if (this.localStream) {
      this.localStream.getTracks().forEach((t) => t.stop());
      this.localStream = null;
    }
    this.micEnabled = false;
    this.micMuted = false;
    this.speaking = false;
    this.closeAllPeers();
    this.emitMicState();
  }

  private emitMicState(): void {
    this.callbacks.onMicStateChange?.(this.micEnabled, this.micMuted, this.speaking, this.micError);
  }

  private startSpeakingMonitor(stream: MediaStream): void {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      this.audioCtx = ctx;
      this.analyser = analyser;

      const buf = new Uint8Array(analyser.frequencyBinCount);
      this.speakTimer = window.setInterval(() => {
        if (!this.analyser || this.micMuted) {
          if (this.speaking) {
            this.speaking = false;
            this.emitMicState();
          }
          return;
        }
        this.analyser.getByteFrequencyData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i];
        const avg = sum / buf.length;
        const nextSpeaking = avg > 16;
        if (nextSpeaking !== this.speaking) {
          this.speaking = nextSpeaking;
          this.emitMicState();
        }
      }, 140);
    } catch {
      // Optional speaking ring monitor; mic still works without it
    }
  }

  private attachLocalTracksToPeer(pc: RTCPeerConnection): boolean {
    if (!this.localStream) return false;
    let added = false;
    const senders = pc.getSenders();
    this.localStream.getTracks().forEach((track) => {
      const existing = senders.find((s) => s.track && s.track.kind === track.kind);
      if (existing) {
        existing.replaceTrack(track).catch(() => {});
      } else {
        pc.addTrack(track, this.localStream!);
        added = true;
      }
    });
    return added;
  }

  private getOrCreatePeer(peerId: string): RTCPeerConnection {
    const existing = this.peers.get(peerId);
    if (existing) {
      this.attachLocalTracksToPeer(existing);
      return existing;
    }

    const pc = new RTCPeerConnection(RTC_CONFIG);
    this.attachLocalTracksToPeer(pc);

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        this.send({
          type: 'rtc:signal',
          toId: peerId,
          signalType: 'ice',
          data: e.candidate,
        });
      }
    };

    pc.ontrack = (e) => {
      let audio = this.audioEls.get(peerId);
      if (!audio) {
        audio = document.createElement('audio');
        audio.autoplay = true;
        audio.muted = false;
        audio.volume = 1.0;
        audio.style.display = 'none';
        document.body.appendChild(audio);
        this.audioEls.set(peerId, audio);
      }
      const stream = e.streams[0] ?? new MediaStream([e.track]);
      audio.srcObject = stream;
      audio.play().catch(() => {});
    };

    this.peers.set(peerId, pc);
    return pc;
  }

  private ensurePeerConnections(renegotiate = false): void {
    if (!this.room || !this.selfId) return;
    for (const member of this.room.members) {
      if (member.id === this.selfId) continue;
      if (renegotiate || this.selfId < member.id) {
        this.initiateCall(member.id);
      }
    }
  }

  private async initiateCall(peerId: string): Promise<void> {
    if (!this.localStream || !peerId || peerId === this.selfId) return;
    try {
      const pc = this.getOrCreatePeer(peerId);
      this.attachLocalTracksToPeer(pc);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      this.send({
        type: 'rtc:signal',
        toId: peerId,
        signalType: 'offer',
        data: offer,
      });
    } catch {
      // Ignore transient signaling errors
    }
  }

  private async handleRtcSignal(fromId: string, signalType: string, data: unknown): Promise<void> {
    if (!fromId || fromId === this.selfId) return;
    try {
      const pc = this.getOrCreatePeer(fromId);
      if (signalType === 'offer') {
        const desc = new RTCSessionDescription(data as RTCSessionDescriptionInit);
        // Handle simultaneous offer glare cleanly: polite peer yields
        if (pc.signalingState !== 'stable') {
          const isPolite = (this.selfId ?? '') > fromId;
          if (!isPolite) return;
          await Promise.all([
            pc.setLocalDescription({ type: 'rollback' }).catch(() => {}),
            pc.setRemoteDescription(desc),
          ]);
        } else {
          await pc.setRemoteDescription(desc);
        }
        this.attachLocalTracksToPeer(pc);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        this.send({
          type: 'rtc:signal',
          toId: fromId,
          signalType: 'answer',
          data: answer,
        });
      } else if (signalType === 'answer') {
        if (pc.signalingState === 'have-local-offer') {
          await pc.setRemoteDescription(new RTCSessionDescription(data as RTCSessionDescriptionInit));
        }
      } else if (signalType === 'ice') {
        await pc.addIceCandidate(new RTCIceCandidate(data as RTCIceCandidateInit));
      }
    } catch {
      // Ignore stale ICE / SDP mismatch on disconnect
    }
  }

  private closePeer(peerId: string): void {
    const pc = this.peers.get(peerId);
    if (pc) {
      pc.close();
      this.peers.delete(peerId);
    }
    const audio = this.audioEls.get(peerId);
    if (audio) {
      audio.srcObject = null;
      audio.remove();
      this.audioEls.delete(peerId);
    }
  }

  private closeAllPeers(): void {
    Array.from(this.peers.keys()).forEach((id) => this.closePeer(id));
  }

  public dispose(): void {
    this.intentionalClose = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.disableMic();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
