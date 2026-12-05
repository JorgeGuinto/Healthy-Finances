import { emptyPlanning } from '../domain/planning';
import { emptyObligations } from '../domain/obligations';
import type { Account, Meta, State } from '../domain/models';

export function metadata(profileId: string): Meta {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    profileId,
    schemaVersion: 1,
    createdAt: now,
    updatedAt: now,
    revision: 1,
  };
}
export const categoryGroups: Record<string, string[]> = {
  Hogar: ['Renta', 'Muebles', 'Decoración', 'Mantenimiento'],
  Servicios: ['Agua', 'Luz', 'Gas', 'Internet', 'Telefonía'],
  Alimentación: ['Despensa', 'Restaurantes', 'Delivery', 'Snacks'],
  Transporte: ['Gasolina', 'Uber', 'Estacionamiento', 'Mantenimiento'],
  Salud: ['Consultas', 'Medicamentos', 'Estudios', 'Dentista'],
  Fitness: ['Gimnasio', 'Suplementos', 'Equipo'],
  'Compras personales': ['Ropa', 'Tecnología', 'Higiene', 'Accesorios'],
  'Entretenimiento y hobbies': ['Videojuegos', 'Pokémon TCG', 'Coleccionables', 'Cine'],
  Mascotas: ['Alimento', 'Veterinario', 'Acuarios', 'Accesorios'],
  Suscripciones: ['Streaming', 'Software', 'Apps'],
  Educación: ['Cursos', 'Certificaciones', 'Libros'],
  Viajes: ['Vuelos', 'Hospedaje', 'Actividades'],
  'Familia y regalos': ['Regalos', 'Apoyos', 'Celebraciones'],
  'Proyectos personales': ['Desarrollo', 'Arte', 'Herramientas'],
  Seguros: ['Auto', 'Vida', 'Médicos'],
  'Gastos financieros': ['Intereses', 'Comisiones', 'Impuestos'],
  Otros: ['Sin clasificar'],
};
export function initialState(mode: 'real' | 'demo'): State {
  const now = new Date().toISOString();
  const profileId = crypto.randomUUID();
  const state: State = {
    profile: {
      id: profileId,
      schemaVersion: 1,
      locale: 'es-MX',
      currency: 'MXN',
      timezone: 'America/Mexico_City',
      mode,
      createdAt: now,
      updatedAt: now,
    },
    ...emptyObligations(),
    ...emptyPlanning(),
    accounts: [],
    categories: [],
    journals: [],
    postings: [],
    reconciliations: [],
    audit: [],
    cards: [],
    statements: [],
    statementAllocations: [],
    cardPayments: [],
    plans: [],
    installments: [],
    installmentPayments: [],
    planRefunds: [],
  };
  for (const subtype of ['opening', 'adjustment'] as const)
    state.accounts.push({
      ...metadata(profileId),
      name: subtype === 'opening' ? 'Patrimonio inicial' : 'Ajustes de patrimonio',
      type: 'equity',
      subtype,
      confirmed: true,
      archived: false,
    });
  function add(name: string, direction: 'expense' | 'income', parentId?: string) {
    const account: Account = {
      ...metadata(profileId),
      name,
      type: direction,
      subtype: 'category',
      confirmed: true,
      archived: false,
    };
    state.accounts.push(account);
    const category = {
      ...metadata(profileId),
      name,
      direction,
      ledgerAccountId: account.id,
      archived: false,
      ...(parentId ? { parentId } : {}),
    };
    state.categories.push(category);
    return category.id;
  }
  for (const [group, children] of Object.entries(categoryGroups)) {
    const parent = add(group, 'expense');
    children.forEach((child) => add(child, 'expense', parent));
  }
  ['Nómina', 'Bono', 'Intereses', 'Ventas', 'Otros ingresos'].forEach((name) =>
    add(name, 'income'),
  );
  return state;
}
