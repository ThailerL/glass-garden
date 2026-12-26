<script module lang="ts">
	import { previewRoot } from '$lib/utils';

	// The preview is proxied under previewUrl; the address bar speaks the path the app itself sees
	export function previewPath(href: string, previewUrl: string): string {
		const root = previewRoot(previewUrl);
		return href.startsWith(root) ? `/${href.slice(root.length)}` : '/';
	}

	// A pasted absolute URL keeps only its path, and nothing may climb out of the prefix
	export function toPreviewUrl(previewUrl: string, typed: string): string {
		const root = previewRoot(previewUrl);
		const trimmed = typed.trim();
		const absolute = URL.parse(trimmed);
		const relative = (absolute ? `${absolute.pathname}${absolute.search}` : trimmed).replace(
			/^\/+/,
			''
		);

		const resolved = URL.parse(relative, root);
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- local to this call, never state
		const target = resolved?.href.startsWith(root) ? resolved : new URL(root);
		const kernel = new URL(previewUrl).search.slice(1);
		if (kernel) target.search = target.search ? `${target.search}&${kernel}` : kernel;
		return target.href;
	}
</script>

<script lang="ts">
	let { previewUrl, path = $bindable('/') }: { previewUrl: string | undefined; path?: string } =
		$props();

	let iframe: HTMLIFrameElement | undefined = $state();
	// Vivari's is relative to this page, and an address can only be resolved against a whole URL
	const base = $derived(previewUrl && new URL(previewUrl, location.href).href);

	export function reload() {
		if (!iframe || !base) return;
		const target = toPreviewUrl(base, path);
		// Assigning the source it already has is not a navigation, so the frame would keep the
		// document it is showing rather than asking for it again
		if (iframe.src === target) iframe.contentWindow?.location.reload();
		else iframe.src = target;
	}

	// Same origin through the proxy, so a link followed inside can be read back
	function showWhereItWent() {
		try {
			const href = iframe?.contentWindow?.location.href;
			if (href && base) path = previewPath(href, base);
		} catch {
			// navigated off-origin, so it is no longer ours to report
		}
	}
</script>

{#if base}
	<!-- Bordered so a preview that paints the same ground as this panel still reads as a page -->
	<iframe
		bind:this={iframe}
		title="Preview"
		src={base}
		onload={showWhereItWent}
		class="h-full w-full rounded-md border bg-background"
	></iframe>
{:else}
	<div class="flex h-full items-center justify-center text-muted-foreground">
		Waiting for server…
	</div>
{/if}
