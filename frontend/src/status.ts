export const STATUS_COLORS: Record<string, string> = {
  green: '#2e9e4f',
  yellow: '#e6a817',
  red: '#d92d20',
  unanalyzed: '#b6bfcc',
}

export const STATUS_LABELS: Record<string, string> = {
  green: 'Healthy',
  yellow: 'Busy',
  red: 'Congested',
  unanalyzed: 'No result',
}

export function statusColor(status?: string | null): string {
  return STATUS_COLORS[status ?? 'unanalyzed'] ?? STATUS_COLORS.unanalyzed
}

export function statusLabel(status?: string | null): string {
  return STATUS_LABELS[status ?? 'unanalyzed'] ?? 'No result'
}
