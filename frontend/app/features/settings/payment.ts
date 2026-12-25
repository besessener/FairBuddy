/** In fours, as on a bank card. */
export function groupedIban(iban: string): string {
  return iban.replace(/(.{4})(?=.)/g, "$1 ");
}

export function maskedIban(iban: string): string {
  return `${iban.slice(0, 4)} •••• ${iban.slice(-4)}`;
}

/** Where people can look up whether the name is really theirs. */
export function paypalPage(handle: string): string {
  return `https://paypal.me/${handle}`;
}
