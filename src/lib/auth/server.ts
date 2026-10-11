import type { APIContext } from 'astro';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { UserProfile } from '@/lib/auth/types';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export type AppAuthContext = {
	supabase: SupabaseClient;
	userId: string;
	accessToken: string;
	profile: UserProfile & { area_id: string };
};

export async function getAppAuthContext(context: APIContext, responseHeaders: Headers): Promise<AppAuthContext | null> {
	const supabase = createSupabaseServerClient(context.request, context.cookies, responseHeaders);
	const { data: claimsData } = await supabase.auth.getClaims();
	const userId = claimsData?.claims?.sub;
	if (!userId || typeof userId !== 'string') {
		console.info('[tickets-auth-context]', JSON.stringify({ claimsPresent: false, sessionPresent: false }));
		return null;
	}

	const { data: sessionData } = await supabase.auth.getSession();
	const accessToken = sessionData.session?.access_token;
	if (!accessToken) {
		console.info('[tickets-auth-context]', JSON.stringify({ claimsPresent: true, sessionPresent: false }));
		return null;
	}

	const { data: profile, error } = await supabase
		.from('usuarios')
		.select('nombre,rol_codigo,area_id,activo')
		.eq('id', userId)
		.maybeSingle();
	if (error || !profile || !profile.activo) {
		console.info('[tickets-auth-context]', JSON.stringify({ claimsPresent: true, sessionPresent: true, profilePresent: Boolean(profile), profileActive: profile?.activo ?? false, profileQueryError: Boolean(error) }));
		return null;
	}

	const { data: area } = await supabase.from('areas').select('nombre').eq('id', profile.area_id).maybeSingle();
	return {
		supabase,
		userId,
		accessToken,
		profile: {
			nombre: profile.nombre,
			rol_codigo: profile.rol_codigo,
			area_id: profile.area_id,
			area_nombre: area?.nombre ?? 'Área no disponible',
			activo: profile.activo,
		},
	};
}
