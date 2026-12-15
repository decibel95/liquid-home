import { describe, expect, it, vi } from 'vitest';
import { fetchReleaseNotes, installCall, releaseNotesMessage, sendUpdate, skipCall } from '../../src/updates/writer';

describe('installCall', () => {
  it('carries the entity and, when given, the backup flag', () => {
    expect(installCall('update.a')).toEqual({ domain: 'update', service: 'install', data: { entity_id: 'update.a' } });
    expect(installCall('update.a', true).data).toEqual({ entity_id: 'update.a', backup: true });
    expect(installCall('update.a', false).data).toEqual({ entity_id: 'update.a', backup: false });
  });
  it('has no backup key when none is given', () => {
    expect('backup' in installCall('update.a').data).toBe(false);
  });
});

describe('skipCall', () => {
  it('is update.skip with the entity', () => {
    expect(skipCall('update.a')).toEqual({ domain: 'update', service: 'skip', data: { entity_id: 'update.a' } });
  });
});

describe('releaseNotesMessage', () => {
  it('is the update/release_notes websocket message', () => {
    expect(releaseNotesMessage('update.a')).toEqual({ type: 'update/release_notes', entity_id: 'update.a' });
  });
});

describe('sendUpdate', () => {
  it('calls hass.callService with domain, service and data', async () => {
    const callService = vi.fn().mockResolvedValue(undefined);
    await sendUpdate({ callService }, installCall('update.a', true));
    expect(callService).toHaveBeenCalledTimes(1);
    expect(callService).toHaveBeenCalledWith('update', 'install', { entity_id: 'update.a', backup: true });
  });
  it('rejects with the error of HA', async () => {
    const callService = vi.fn().mockRejectedValue(new Error('no'));
    await expect(sendUpdate({ callService }, skipCall('update.a'))).rejects.toThrow('no');
  });
});

describe('fetchReleaseNotes', () => {
  it('sends the websocket message and returns the text', async () => {
    const callWS = vi.fn().mockResolvedValue('## Notes');
    await expect(fetchReleaseNotes({ callWS }, 'update.a')).resolves.toBe('## Notes');
    expect(callWS).toHaveBeenCalledTimes(1);
    expect(callWS).toHaveBeenCalledWith({ type: 'update/release_notes', entity_id: 'update.a' });
  });
  it('returns null for null, empty, blank and non-text answers', async () => {
    for (const answer of [null, undefined, '', '   ', 4, {}, ['x']]) {
      const callWS = vi.fn().mockResolvedValue(answer);
      await expect(fetchReleaseNotes({ callWS }, 'update.a')).resolves.toBeNull();
    }
  });
  it('returns null when hass has no callWS', async () => {
    await expect(fetchReleaseNotes({}, 'update.a')).resolves.toBeNull();
  });
  it('rejects when the websocket call fails', async () => {
    const callWS = vi.fn().mockRejectedValue(new Error('unknown command'));
    await expect(fetchReleaseNotes({ callWS }, 'update.a')).rejects.toThrow('unknown command');
  });
});
