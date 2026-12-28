import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { FsChangeEvent, Vivari } from '@vivari/core';
import type { FileRefresh } from './refresh.svelte';
import { refreshOnWrites } from './watch';

function fakeContainer() {
	const { readable, writable } = new TransformStream<FsChangeEvent, FsChangeEvent>();
	const writer = writable.getWriter();
	const watcher = Object.assign(readable, { close: vi.fn() });
	const watch = vi.fn(() => watcher);
	return {
		container: { fs: { watch } } as unknown as Vivari,
		watch,
		close: watcher.close,
		report: (kind: FsChangeEvent['kind'], path: string) => writer.write({ kind, path })
	};
}

const bump = vi.fn();
const refresh = { bump } as unknown as FileRefresh;

beforeEach(() => {
	bump.mockReset();
	vi.useFakeTimers();
});
afterEach(() => {
	vi.useRealTimers();
});

it('re-reads the listings once for a burst of new files', async () => {
	const { container, watch, report } = fakeContainer();
	refreshOnWrites(container, '/node', refresh);
	expect(watch).toHaveBeenCalledWith('/node');

	await report('rename', '/node/a');
	await report('rename', '/node/b');
	await vi.advanceTimersByTimeAsync(1000);
	expect(bump).toHaveBeenCalledTimes(1);

	await report('rename', '/node/c');
	await vi.advanceTimersByTimeAsync(1000);
	expect(bump).toHaveBeenCalledTimes(2);
});

it('ignores a file edited in place', async () => {
	const { container, report } = fakeContainer();
	refreshOnWrites(container, '/node', refresh);

	await report('change', '/node/app.log');
	await vi.advanceTimersByTimeAsync(1000);
	expect(bump).not.toHaveBeenCalled();
});

it('stops watching, and drops a re-read still waiting', async () => {
	const { container, close, report } = fakeContainer();
	const stop = refreshOnWrites(container, '/node', refresh);

	await report('rename', '/node/a');
	await vi.advanceTimersByTimeAsync(1);
	stop();
	await vi.advanceTimersByTimeAsync(1000);
	expect(close).toHaveBeenCalled();
	expect(bump).not.toHaveBeenCalled();
});
