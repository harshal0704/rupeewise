/**
 * NSE / BSE trading holiday calendar (indicative official lists).
 * Update once yearly when exchanges publish the next calendar.
 */
export const NSE_HOLIDAYS: Record<string, Record<string, string>> = {
  '2025': {
    '2025-02-26': 'Mahashivratri',
    '2025-03-14': 'Holi',
    '2025-03-31': 'Id-Ul-Fitr (Ramzan Id)',
    '2025-04-10': 'Shri Mahavir Jayanti',
    '2025-04-14': 'Dr. Baba Saheb Ambedkar Jayanti',
    '2025-04-18': 'Good Friday',
    '2025-05-01': 'Maharashtra Day',
    '2025-08-15': 'Independence Day',
    '2025-08-27': 'Ganesh Chaturthi',
    '2025-10-02': 'Mahatma Gandhi Jayanti / Dussehra',
    '2025-10-21': 'Diwali Laxmi Pujan',
    '2025-10-22': 'Balipratipada',
    '2025-11-05': 'Prakash Gurpurb Sri Guru Nanak Dev',
    '2025-12-25': 'Christmas',
  },
  '2026': {
    '2026-01-26': 'Republic Day',
    '2026-02-15': 'Mahashivratri',
    '2026-03-04': 'Holi',
    '2026-03-21': 'Id-Ul-Fitr (Ramzan Id)',
    '2026-03-26': 'Ram Navami',
    '2026-04-01': 'Annual Bank Closing',
    '2026-04-03': 'Good Friday',
    '2026-04-14': 'Dr. Baba Saheb Ambedkar Jayanti',
    '2026-05-01': 'Maharashtra Day',
    '2026-05-28': 'Bakri Id',
    '2026-08-15': 'Independence Day',
    '2026-08-26': 'Ganesh Chaturthi',
    '2026-10-02': 'Mahatma Gandhi Jayanti',
    '2026-10-20': 'Dussehra',
    '2026-11-08': 'Diwali Laxmi Pujan',
    '2026-11-10': 'Balipratipada',
    '2026-11-24': 'Prakash Gurpurb Sri Guru Nanak Dev',
    '2026-12-25': 'Christmas',
  },
  '2027': {
    '2027-01-26': 'Republic Day',
    '2027-03-06': 'Mahashivratri',
    '2027-03-22': 'Holi',
    '2027-03-26': 'Good Friday',
    '2027-04-10': 'Id-Ul-Fitr (Ramzan Id)',
    '2027-04-14': 'Dr. Baba Saheb Ambedkar Jayanti',
    '2027-05-01': 'Maharashtra Day',
    '2027-08-15': 'Independence Day',
    '2027-10-02': 'Mahatma Gandhi Jayanti',
    '2027-10-29': 'Diwali Laxmi Pujan',
    '2027-10-30': 'Balipratipada',
    '2027-12-25': 'Christmas',
  },
};

export function getHolidayName(ymd: string): string | null {
  const year = ymd.slice(0, 4);
  return NSE_HOLIDAYS[year]?.[ymd] ?? null;
}

export function isTradingHoliday(ymd: string): boolean {
  return getHolidayName(ymd) !== null;
}

export function listHolidaysForYear(year: number): { date: string; name: string }[] {
  const map = NSE_HOLIDAYS[String(year)] ?? {};
  return Object.entries(map).map(([date, name]) => ({ date, name }));
}
