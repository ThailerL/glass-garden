import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { boot, calls, flush } = vi.hoisted(() => {
	const calls: string[] = [];
	const flush = vi.fn();
	const container = {
		internal: { restoreRoots: async (roots: string[]) => void calls.push(`restore ${roots}`) },
		fs: { rm: async (path: string) => void calls.push(`rm ${path}`), flush }
	};
	return { boot: vi.fn().mockResolvedValue(container), calls, flush };
});
vi.mock('@vivari/core', () => ({ Vivari: { boot } }));
vi.mock('./vm-error-stacks', () => ({ patchErrorStacks: vi.fn() }));

import {
	getContainer,
	leavePage,
	removeProjectFiles,
	setActiveProject,
	setStoredProjects
} from '$lib/container';

it('boots with every project but the open one left on disk', async () => {
	const ids = ['p1', 'p2'];
	setStoredProjects(() => ids);
	setActiveProject('p2');
	// Made after registering, as a project created before the boot would be
	ids.push('p3');
	await getContainer();
	expect(boot).toHaveBeenCalledWith({
		deferRestoreRoots: ['/projects/p1', '/projects/p3'],
		deferCacheFiles: true
	});
});

it('restores a project before deleting it, so no folder is missed', async () => {
	await getContainer();
	await removeProjectFiles('p1');
	expect(calls).toEqual(['restore /projects/p1', 'rm /projects/p1']);
});

describe('leavePage', () => {
	const assign = vi.fn();
	beforeEach(() => {
		assign.mockReset();
		vi.stubGlobal('location', { assign });
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('waits for the files to reach disk before leaving', async () => {
		let flushed = () => {};
		flush.mockReturnValueOnce(new Promise<void>((resolve) => (flushed = resolve)));
		await getContainer();

		const left = leavePage('/next');
		await Promise.resolve();
		expect(assign).not.toHaveBeenCalled();

		flushed();
		await left;
		expect(assign).toHaveBeenCalledWith('/next');
	});

	it('leaves anyway when the files cannot be flushed', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		flush.mockRejectedValueOnce(new Error('disk full'));
		await getContainer();

		await leavePage('/next');
		expect(assign).toHaveBeenCalledWith('/next');
	});
});
