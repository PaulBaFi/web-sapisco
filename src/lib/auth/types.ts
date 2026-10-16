export interface UserProfile {
	nombre: string;
	email?: string | null;
	rol_codigo: 'SOLICITANTE' | 'TECNICO' | 'ADMIN';
	area_nombre: string;
	activo: boolean;
}
