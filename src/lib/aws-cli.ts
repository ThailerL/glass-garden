import type { Vivari } from '@vivari/core';

// Already on every shell's PATH, and rebuilt from the runtime image on each boot - so this is
// written each time rather than mounted, and PATH is never touched
const INSTALL_DIRECTORY = '/bin';

export async function installAwsCli(container: Vivari) {
	const response = await fetch('/vendor/aws-cli/aws.js', { cache: 'no-cache' });
	if (!response.ok) {
		throw new Error('The vendored aws command is missing - run npm run vendor');
	}
	const bytes = new Uint8Array(await response.arrayBuffer());
	await container.fs.writeFile(`${INSTALL_DIRECTORY}/aws`, bytes);
}
