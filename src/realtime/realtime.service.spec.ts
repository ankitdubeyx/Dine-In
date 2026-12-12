import { firstValueFrom, take, toArray } from 'rxjs';
import { RealtimeService } from './realtime.service';

describe('RealtimeService', () => {
  let service: RealtimeService;

  beforeEach(() => {
    service = new RealtimeService();
  });

  afterEach(() => {
    service.onModuleDestroy();
  });

  it('replays missed events on reconnect via Last-Event-ID', async () => {
    service.emitToStaff('rest-1', 'order.placed', { orderId: 'o1' });
    service.emitToStaff('rest-1', 'order.placed', { orderId: 'o2' });
    service.emitToStaff('rest-1', 'order.status_changed', { orderId: 'o1', status: 'accepted' });

    const replayed = await firstValueFrom(
      service.subscribeStaff('rest-1', '1').pipe(take(2), toArray()),
    );

    expect(replayed).toHaveLength(2);
    expect(replayed[0].id).toBe('2');
    expect(replayed[1].id).toBe('3');
    expect(replayed[1].type).toBe('order.status_changed');
  });

  it('isolates session channels and supports polling fallback', () => {
    service.emitToSession('sess-1', 'order.placed', { orderId: 'o1' });
    service.emitToSession('sess-2', 'order.placed', { orderId: 'o2' });

    const poll1 = service.pollSession('sess-1', '0');
    expect(poll1.lastEventId).toBe('1');
    expect(poll1.events).toHaveLength(1);
    expect(poll1.events[0].data).toEqual({ orderId: 'o1' });

    const poll1Empty = service.pollSession('sess-1', '1');
    expect(poll1Empty.events).toHaveLength(0);
  });

  it('completes active SSE streams immediately on module destroy so server shuts down cleanly', async () => {
    const completion = firstValueFrom(
      service.subscribeStaff('rest-1').pipe(toArray()),
    );
    service.emitToStaff('rest-1', 'order.placed', { orderId: 'o1' });
    service.onModuleDestroy();
    const received = await completion;
    expect(received).toHaveLength(1);
    expect(received[0].type).toBe('order.placed');
  });
});
