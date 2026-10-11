export interface UserProfile {
	nombre: string;
	rol_codigo: 'SOLICITANTE' | 'TECNICO' | 'ADMIN';
	area_nombre: string;
	activo: boolean;
}
