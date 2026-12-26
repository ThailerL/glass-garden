import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { Node } from '@xyflow/svelte';
import type { Vivari } from '@vivari/core';
import { npmInstall } from './shared';
import { setActiveProject } from '$lib/container';
import { captureLines } from '$lib/resource-log.svelte';

// Only the calls npmInstall makes
function fakeContainer(
	manifest: string | undefined,
	{ exitCode = 0, lockfile, status }: { exitCode?: number; lockfile?: string; status?: string } = {}
) {
	const spawns: { command: string; args: string[]; cwd?: string }[] = [];
	const container = {
		fs: {
			readFile: async (path: string) => {
				const file = path.endsWith('/package-lock.json') ? lockfile : manifest;
				if (file === undefined) throw new Error('ENOENT');
				return file;
			}
		},
		ensureDeps: async () => {
			if (!status) throw new Error('no saved install');
			return { status };
		},
		spawn: async (command: string, args: string[], options?: { cwd?: string }) => {
			spawns.push({ command, args, cwd: options?.cwd });
			return { output: undefined, exit: Promise.resolve(exitCode) };
		}
	} as unknown as Vivari;
	return { container, spawns };
}

const node = { id: 'n1' } as Node;

describe('npmInstall', () => {
	beforeEach(() => setActiveProject('p1'));

	it('installs when the manifest declares dependencies', async () => {
		const { container, spawns } = fakeContainer('{"dependencies":{"express":"^5.1.0"}}');
		await npmInstall(node, container);
		expect(spawns).toEqual([{ command: 'npm', args: ['install'], cwd: '/projects/p1/nodes/n1' }]);
	});

	it('installs for devDependencies and optionalDependencies too', async () => {
		for (const group of ['devDependencies', 'optionalDependencies']) {
			const { container, spawns } = fakeContainer(`{"${group}":{"vitest":"^4"}}`);
			await npmInstall(node, container);
			expect(spawns).toHaveLength(1);
		}
	});

	it('skips an app with nothing to install, which costs seconds of startup', async () => {
		const { container, spawns } = fakeContainer('{"name":"web-app","type":"module"}');
		await npmInstall(node, container);
		expect(spawns).toEqual([]);
	});

	it('skips an empty dependency block rather than reading it as work', async () => {
		const { container, spawns } = fakeContainer('{"dependencies":{}}');
		await npmInstall(node, container);
		expect(spawns).toEqual([]);
	});

	it('skips a node with no manifest, where npm would fail outright', async () => {
		const { container, spawns } = fakeContainer(undefined);
		await npmInstall(node, container);
		expect(spawns).toEqual([]);
	});

	it('lets npm report a manifest it cannot parse', async () => {
		const { container, spawns } = fakeContainer('{ not json');
		await npmInstall(node, container);
		expect(spawns).toHaveLength(1);
	});

	it('still fails the prepare when an install it did run rejects', async () => {
		const { container } = fakeContainer('{"dependencies":{"express":"^5"}}', { exitCode: 1 });
		await expect(npmInstall(node, container)).rejects.toThrow('npm install exited 1');
	});

	const manifest = '{"dependencies":{"express":"^5.1.0","ms":"^2"}}';
	const lockfile = '{"packages":{"":{"dependencies":{"ms":"^2","express":"^5.1.0"}}}}';

	it('restores a saved install instead of running npm, and says so', async () => {
		const { container, spawns } = fakeContainer(manifest, { lockfile, status: 'restored' });
		const lines: string[] = [];
		await npmInstall(node, container, (output) => captureLines(output, (l) => lines.push(l)));
		expect(spawns).toEqual([]);
		await vi.waitFor(() => expect(lines).toEqual(['Restored packages from the last install']));
	});

	it('runs npm when the manifest has moved on from the lockfile', async () => {
		const edited = '{"dependencies":{"express":"^5.1.0","ms":"^2","is-odd":"^3"}}';
		const { container, spawns } = fakeContainer(edited, { lockfile, status: 'restored' });
		await npmInstall(node, container);
		expect(spawns).toHaveLength(1);
	});

	it.each(['missing', 'present', undefined])(
		'runs npm when restoring answers %s',
		async (status) => {
			const { container, spawns } = fakeContainer(manifest, { lockfile, status });
			await npmInstall(node, container);
			expect(spawns).toHaveLength(1);
		}
	);
});
