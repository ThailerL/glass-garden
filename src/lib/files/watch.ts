import type { Vivari } from '@vivari/core';
import type { FileRefresh } from './refresh.svelte';

// An npm install reports hundreds of entries, so they share one re-read
const COALESCE_MS = 100;

export function refreshOnWrites(container: Vivari, root: string, refresh: FileRefresh) {
	const watcher = container.fs.watch(root);
	let pending: ReturnType<typeof setTimeout> | undefined;

	async function follow() {
		// Iterated because a watcher given a callback queues its events forever
		for await (const { kind } of watcher) {
			// Editing a file in place leaves every listing as it was
			if (kind !== 'rename') continue;
			pending ??= setTimeout(() => {
				pending = undefined;
				refresh.bump();
			}, COALESCE_MS);
		}
	}
	void follow();

	return () => {
		watcher.close();
		clearTimeout(pending);
	};
}
