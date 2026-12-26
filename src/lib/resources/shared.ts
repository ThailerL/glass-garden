import type { Node } from '@xyflow/svelte';
import type { FileSystemTree, Vivari, VivariProcess } from '@vivari/core';
import * as resourceFiles from 'virtual:resource-files';
import type { Capture, ConnectedNode, InstanceHandle, Supply } from './types';
import { nodeDirectory } from '../container';
import { nodeName } from '../graph-state.svelte';
import type { TextOutput } from '../resource-log.svelte';
import { localAddress } from '$lib/utils';

// Apostrophes and accents are folded away rather than becoming separators, so
// "Bob's Orders DB" reads as one word per word
export function slugify(
	text: string,
	// Narrowed because the separator lands inside a RegExp character class
	options: { separator: '-' | '_'; case: 'upper' | 'lower'; maxLength?: number }
) {
	const folded = text
		.normalize('NFD')
		.replace(/['\u2019]/g, '')
		.replace(/\p{Diacritic}/gu, '');
	return (options.case === 'upper' ? folded.toUpperCase() : folded.toLowerCase())
		.replace(/[^a-z0-9]+/gi, options.separator)
		.replace(new RegExp(`^[${options.separator}]+`), '')
		.slice(0, options.maxLength)
		.replace(new RegExp(`[${options.separator}]+$`), '');
}

// How a node's name becomes the prefix of the environment variables naming it, so a
// consumer wired to several resources gets meaningful names. One convention across every
// kind of variable - <SLUG>_URL, <SLUG>_BUCKET - and every kind of consumer
export function envSlug(node: Node) {
	return slugify(nodeName(node), { separator: '_', case: 'upper' }) || 'RESOURCE';
}

// What an endpoint supplies: the address it listens on
export function addressSupply(soleName: string) {
	return (_node: Node, port: number): Supply => ({
		suffix: 'URL',
		value: localAddress(port),
		soleName
	});
}

const DEPENDENCY_GROUPS = ['dependencies', 'devDependencies', 'optionalDependencies'] as const;

// An install with nothing to install still costs seconds, and npm refuses outright without a
// manifest, so the manifest decides whether it runs at all
async function hasDependencies(container: Vivari, directory: string): Promise<boolean> {
	const manifest = await container.fs
		.readFile(`${directory}/package.json`, 'utf-8')
		.catch(() => '');
	if (!manifest) return false;
	let parsed: Record<string, unknown>;
	try {
		parsed = JSON.parse(manifest);
	} catch {
		// npm is the one that should report a manifest it cannot read
		return true;
	}
	return DEPENDENCY_GROUPS.some(
		(group) => Object.keys((parsed[group] as object | undefined) ?? {}).length > 0
	);
}

// Vivari finds saved packages by lockfile alone, so a stale one would miss new dependencies
async function lockfileIsCurrent(container: Vivari, directory: string): Promise<boolean> {
	const readJson = async (name: string) =>
		JSON.parse(await container.fs.readFile(`${directory}/${name}`, 'utf-8'));
	const sorted = (group?: Record<string, string>) =>
		JSON.stringify(Object.entries(group ?? {}).sort());
	try {
		const [manifest, lockfile] = await Promise.all([
			readJson('package.json'),
			readJson('package-lock.json')
		]);
		const locked = lockfile.packages[''];
		return DEPENDENCY_GROUPS.every((group) => sorted(manifest[group]) === sorted(locked[group]));
	} catch {
		return false;
	}
}

// The VM never keeps node_modules across a page load, but it does save each install
async function restorePackages(container: Vivari, directory: string): Promise<boolean> {
	if (!(await lockfileIsCurrent(container, directory))) return false;
	const result = await container.ensureDeps(directory).catch(() => undefined);
	return result?.status === 'restored';
}

function lineOutput(line: string): TextOutput {
	return new ReadableStream<string>({
		start(controller) {
			controller.enqueue(`${line}\n`);
			controller.close();
		}
	});
}

export async function npmInstall(node: Node, container: Vivari, capture?: Capture) {
	const directory = nodeDirectory(node.id);
	if (!(await hasDependencies(container, directory))) return;
	if (await restorePackages(container, directory)) {
		capture?.(lineOutput('Restored packages from the last install'));
		return;
	}

	const installProcess = await container.spawn('npm', ['install'], { cwd: directory });
	capture?.(installProcess.output);
	const code = await installProcess.exit;
	// The code separates npm running and rejecting the install from npm never running
	if (code !== 0) {
		throw new Error(`npm install exited ${code}`);
	}
}

// For a hidden process that imports ./_harness/lib.js. Never a tree the reader edits
export function withHarness(files: FileSystemTree): FileSystemTree {
	return { ...files, _harness: { directory: resourceFiles._harness } };
}

export function runningPort({ instances }: ConnectedNode): number | null {
	return instances.find((instance) => instance.status === 'running')?.port ?? null;
}

// Wraps the common case of an instance that is exactly one process
export function processHandle(process: VivariProcess): InstanceHandle {
	return {
		exited: process.exit,
		stop: async () => {
			process.kill();
			await process.exit;
		},
		output: process.output,
		pid: process.pid
	};
}
