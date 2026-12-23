export function formatTime(seconds: number): string {
  const totalTenths = Math.floor(Math.max(0, seconds) * 10);
  const minutes = Math.floor(totalTenths / 600);
  const secondsPart = Math.floor((totalTenths % 600) / 10);
  const tenths = totalTenths % 10;

  return `${minutes}:${String(secondsPart).padStart(2, '0')}.${tenths}`;
}
