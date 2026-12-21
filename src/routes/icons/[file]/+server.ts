import { error } from '@sveltejs/kit';
import { Resvg } from '@resvg/resvg-js';
import { drawIcon, iconNamed, ICONS } from '#lib/pwa/icons.ts';
import type { EntryGenerator, RequestHandler } from './$types';

// The icons the manifest, iOS and notifications name: drawn once, when the
// site is built (src/lib/pwa/icons.ts).
export const prerender = true;

export const entries: EntryGenerator = () => ICONS.map((icon) => ({ file: icon.file }));

export const GET: RequestHandler = ({ params }) => {
	const icon = iconNamed(params.file);
	if (!icon) error(404, 'No such icon');
	const png = new Resvg(drawIcon(icon), {
		fitTo: { mode: 'width', value: icon.size },
		font: { loadSystemFonts: false }
	})
		.render()
		.asPng();
	return new Response(png as BodyInit, { headers: { 'content-type': 'image/png' } });
};
