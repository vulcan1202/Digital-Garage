export const queryKeys = {
  vehicles: ['vehicles'] as const,
  vehicle: (id: number) => ['vehicles', id] as const,
  vehiclePhotos: (vehicleId: number) => ['vehicles', vehicleId, 'photos'] as const,
  refuels: (vehicleId: number) => ['refuels', vehicleId] as const,
  fuelPrices: (date: string) => ['fuelPrices', date] as const,
  maintenance: (vehicleId: number) => ['maintenance', vehicleId] as const,
  reminders: (vehicleId: number) => ['reminders', vehicleId] as const,
  modifications: (vehicleId: number) => ['modifications', vehicleId] as const,
  modificationDetail: (id: number) => ['modifications', 'detail', id] as const,
  timeline: (vehicleId: number) => ['timeline', vehicleId] as const,
  costAnalytics: (vehicleId: number, months?: number) => ['costAnalytics', vehicleId, months ?? 12] as const,
  recurringExpenses: (vehicleId: number, category?: string) =>
    ['recurringExpenses', vehicleId, category ?? 'all'] as const,
  recurringStatus: (vehicleId: number) => ['recurringStatus', vehicleId] as const,
};
