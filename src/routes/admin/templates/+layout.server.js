import { redirect } from '@sveltejs/kit';

export function load({ cookies, url }) {
	// Parent /admin/+layout.server.js enforces master session; redirect legacy /admin/templates/login
	if (url.pathname === '/admin/templates/login' && cookies.get('session') === 'master') {
		throw redirect(303, '/admin/templates');
	}
}
