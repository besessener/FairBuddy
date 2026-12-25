import { defineMessages } from "../../../lib/i18n/core";

export const messages = defineMessages(
  {
    tooLarge: {
      one: "{names} has more than {max} people, counting those who have left, so it was left out. All other groups are there.",
      other:
        "{names} have more than {max} people, counting those who have left, so they were left out. All other groups are there.",
    },
    elsewhere:
      "Part of this is in another account already. Sign in there to move the rest.",
  },
  {
    tooLarge: {
      one: "{names} hat mehr als {max} Personen, wenn man die mitzählt, die nicht mehr dabei sind, und fehlt deshalb. Alle anderen Gruppen sind da.",
      other:
        "{names} haben mehr als {max} Personen, wenn man die mitzählt, die nicht mehr dabei sind, und fehlen deshalb. Alle anderen Gruppen sind da.",
    },
    elsewhere:
      "Ein Teil davon ist schon in einem anderen Konto. Melde dich dort an, um den Rest zu übernehmen.",
  },
);
