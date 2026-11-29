import { redirect } from '@sveltejs/kit';

export function load({ cookies, url }) {
	const session = cookies.get('session');
	const isLoginRoute =
		url.pathname === '/admin/login' || url.pathname === '/admin/templates/login';

	if (session !== 'master' && !isLoginRoute) {
		const redirectTo = encodeURIComponent(`${url.pathname}${url.search}`);
		throw redirect(303, `/admin/login?redirectTo=${redirectTo}`);
	}

	return {
		isAuthenticated: session === 'master'
	};
}
