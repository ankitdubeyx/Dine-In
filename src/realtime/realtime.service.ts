import { Injectable, MessageEvent, OnModuleDestroy } from '@nestjs/common';
import {
  concat,
  from,
  interval,
  map,
  merge,
  Observable,
  Subject,
  takeUntil,
} from 'rxjs';

export interface RealtimeEnvelope {
  id: string;
  type: string;
  data: Record<string, unknown>;
  timestamp: string;
}

interface ChannelState {
  subject: Subject<MessageEvent>;
  history: RealtimeEnvelope[];
  seq: number;
}

const MAX_BUFFER_SIZE = 200;
const HEARTBEAT_INTERVAL_MS = 20_000;

@Injectable()
export class RealtimeService implements OnModuleDestroy {
  private readonly channels = new Map<string, ChannelState>();
  private readonly destroy$ = new Subject<void>();

  emitToStaff(
    restaurantId: string,
    type: string,
    data: Record<string, unknown>,
  ): RealtimeEnvelope {
    return this.publish(`staff:${restaurantId}`, type, data);
  }

  emitToSession(
    sessionId: string,
    type: string,
    data: Record<string, unknown>,
  ): RealtimeEnvelope {
    return this.publish(`session:${sessionId}`, type, data);
  }

  subscribeStaff(
    restaurantId: string,
    lastEventId?: string,
  ): Observable<MessageEvent> {
    return this.subscribe(`staff:${restaurantId}`, lastEventId);
  }

  subscribeSession(
    sessionId: string,
    lastEventId?: string,
  ): Observable<MessageEvent> {
    return this.subscribe(`session:${sessionId}`, lastEventId);
  }

  pollStaff(restaurantId: string, afterEventId?: string) {
    return this.poll(`staff:${restaurantId}`, afterEventId);
  }

  pollSession(sessionId: string, afterEventId?: string) {
    return this.poll(`session:${sessionId}`, afterEventId);
  }

  onModuleDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    for (const channel of this.channels.values()) {
      channel.subject.complete();
    }
    this.channels.clear();
  }

  private getOrCreateChannel(key: string): ChannelState {
    let channel = this.channels.get(key);
    if (!channel) {
      channel = {
        subject: new Subject<MessageEvent>(),
        history: [],
        seq: 0,
      };
      this.channels.set(key, channel);
    }
    return channel;
  }

  private publish(
    channelKey: string,
    type: string,
    data: Record<string, unknown>,
  ): RealtimeEnvelope {
    const channel = this.getOrCreateChannel(channelKey);
    channel.seq += 1;
    const envelope: RealtimeEnvelope = {
      id: String(channel.seq),
      type,
      data,
      timestamp: new Date().toISOString(),
    };

    channel.history.push(envelope);
    if (channel.history.length > MAX_BUFFER_SIZE) {
      channel.history.shift();
    }

    channel.subject.next(this.toMessageEvent(envelope));
    return envelope;
  }

  private subscribe(
    channelKey: string,
    lastEventId?: string,
  ): Observable<MessageEvent> {
    const channel = this.getOrCreateChannel(channelKey);
    const missed = this.getMissedEvents(channel, lastEventId).map((e) =>
      this.toMessageEvent(e),
    );

    const heartbeats$ = interval(HEARTBEAT_INTERVAL_MS).pipe(
      map(
        (): MessageEvent => ({
          type: 'heartbeat',
          data: { timestamp: new Date().toISOString() },
        }),
      ),
    );

    const live$ = merge(channel.subject.asObservable(), heartbeats$).pipe(
      takeUntil(this.destroy$),
    );
    return missed.length > 0 ? concat(from(missed), live$) : live$;
  }

  private poll(channelKey: string, afterEventId?: string) {
    const channel = this.getOrCreateChannel(channelKey);
    const events = this.getMissedEvents(channel, afterEventId);
    return {
      lastEventId: String(channel.seq),
      events,
    };
  }

  private getMissedEvents(
    channel: ChannelState,
    afterEventId?: string,
  ): RealtimeEnvelope[] {
    if (!afterEventId) {
      return [];
    }
    const parsed = Number(afterEventId);
    if (!Number.isFinite(parsed) || parsed < 0) {
      return [];
    }
    return channel.history.filter((ev) => Number(ev.id) > parsed);
  }

  private toMessageEvent(envelope: RealtimeEnvelope): MessageEvent {
    return {
      id: envelope.id,
      type: envelope.type,
      data: envelope.data,
    };
  }
}
