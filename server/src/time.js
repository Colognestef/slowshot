// 9:00 Uhr deutscher Zeit am Morgen nach dem Partytag, unabhängig von Sommerzeit und Serverstandort.
export function revealTime(date) {
  const [y, m, d] = date.split('-').map(Number);
  const want = Date.UTC(y, m - 1, d + 1, 9);
  const hour = t => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(t).map(x => [x.type, +x.value]));
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  };
  return want - (hour(want) - want);
}
