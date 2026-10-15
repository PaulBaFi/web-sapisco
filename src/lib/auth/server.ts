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
	let claims: Record<string, unknown> | null = context.locals.authAttempted ? context.locals.authClaims ?? null : null;
	if (!context.locals.authAttempted) {
		const { data } = await supabase.auth.getClaims();
		claims = data?.claims as Record<string, unknown> | null;
	}
	if (context.locals.authTransientError) return null;
	const userId = claims?.sub;
	if (!userId || typeof userId !== 'string') {
		return null;
	}

	const { data: sessionData } = await supabase.auth.getSession();
	const accessToken = sessionData.session?.access_token;
	if (!accessToken) {
		return null;
	}

	const { data: profile, error } = await supabase
		.from('usuarios')
		.select('nombre,rol_codigo,area_id,activo')
		.eq('id', userId)
		.maybeSingle();
	if (error || !profile || !profile.activo) {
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
