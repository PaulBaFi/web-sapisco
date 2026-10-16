export type NavigationRole = 'SOLICITANTE' | 'TECNICO' | 'ADMIN';

export type NavigationIcon = 'home' | 'ticket' | 'inbox' | 'list' | 'chart';

export interface NavigationItem {
	key: string;
	label: string;
	href: string;
	icon: NavigationIcon;
	roles: NavigationRole[];
}

export const navigationItems: NavigationItem[] = [
	{ key: 'dashboard', label: 'Inicio', href: '/dashboard', icon: 'home', roles: ['SOLICITANTE', 'TECNICO', 'ADMIN'] },
	{ key: 'tickets', label: 'Mis tickets', href: '/dashboard/tickets', icon: 'ticket', roles: ['SOLICITANTE', 'TECNICO', 'ADMIN'] },
	{ key: 'support', label: 'Soporte', href: '/dashboard/soporte', icon: 'inbox', roles: ['TECNICO', 'ADMIN'] },
	{ key: 'admin-tickets', label: 'Administración', href: '/dashboard/admin/tickets', icon: 'list', roles: ['ADMIN'] },
	{ key: 'reports', label: 'Reportes', href: '/dashboard/reportes', icon: 'chart', roles: ['ADMIN'] },
];

export function visibleNavigation(role: NavigationRole) {
	return navigationItems.filter((item) => item.roles.includes(role));
}
