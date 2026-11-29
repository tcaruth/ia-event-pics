import { MASTER_ADMIN_PASSWORD } from '$env/static/private';
import { fail, redirect } from '@sveltejs/kit';

export const actions = {
	default: async ({ request, cookies, url }) => {
		const data = await request.formData();
		const password = data.get('password');

		if (password && password === MASTER_ADMIN_PASSWORD) {
			cookies.set('session', 'master', {
				path: '/',
				httpOnly: true,
				sameSite: 'strict',
				secure: process.env.NODE_ENV === 'production',
				maxAge: 60 * 60 * 24 * 7 // 7 days
			});

			const rawRedirect = url.searchParams.get('redirectTo') || '/admin';
			const safeRedirect =
				rawRedirect.startsWith('/') && !rawRedirect.startsWith('//') ? rawRedirect : '/admin';
			throw redirect(303, safeRedirect);
		}

		return fail(400, { error: 'Invalid master admin password' });
	}
};
