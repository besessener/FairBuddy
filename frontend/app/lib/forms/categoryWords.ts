import type { Category } from "../client";
import { fold } from "../ledger";

/**
 * Words of English and German titles, without accents. Up to four letters have to be a word of their
 * own; longer ones also count at the start or the end of one, as in "Zugticket" or "groceries".
 */
const WORDS: Partial<Record<Category, string>> = {
  food:
    "dinner lunch breakfast brunch supper coffee cafe restaurant pizza pizzeria burger sushi kebab doner beer beers " +
    "wine bar pub drinks cocktail snack bakery takeaway takeout icecream tapas ramen pasta tea tee bier wein essen " +
    "mittag abendessen fruhstuck kaffee kuchen backer backerei kneipe getranke imbiss eis lieferando gelato dessert",
  groceries:
    "groceries grocery supermarket market shopping list food shop einkauf einkaufe supermarkt lebensmittel " +
    "wocheneinkauf rewe edeka aldi lidl kaufland penny netto tesco costco walmart wochenmarkt getrankemarkt drogerie dm rossmann",
  transport:
    "taxi uber bolt lyft bus tram train metro subway flight flights plane ferry fuel petrol parking toll " +
    "transport transfer airport ticket tickets bike scooter carsharing zug bahn flug fluge fahre benzin tanken sprit parken " +
    "maut fahrkarte mietwagen rental car auto fahrt tankstelle diesel vignette",
  lodging:
    "hotel hostel airbnb apartment accommodation lodging camping campsite motel unterkunft ferienwohnung " +
    "ferienhaus pension ubernachtung zimmer booking cottage cabin hutte jugendherberge",
  activities:
    "cinema movie movies museum concert theatre theater tour zoo climbing bowling festival spa sauna ski skipass " +
    "castle surfing diving escape game games kino konzert schwimmbad klettern eintritt eintrittskarten ausflug freizeitpark sport fitness gym therme",
  shopping:
    "clothes clothing shoes souvenir souvenirs amazon ikea furniture electronics kleidung schuhe andenken mobel " +
    "elektronik book books buch bucher baumarkt",
  home:
    "rent electricity power internet wifi water heating gas cleaning insurance phone netflix spotify subscription " +
    "bills miete strom wasser heizung nebenkosten putzen putzmittel versicherung telefon handy rundfunk gez abo haushalt reparatur",
  health:
    "pharmacy doctor medicine dentist hospital apotheke arzt zahnarzt medikament medikamente krankenhaus physio drugstore",
  gifts:
    "gift gifts present birthday flowers wedding geschenk geschenke geburtstag blumen hochzeit weihnachten christmas",
};

const LONG = 5;

const CATEGORY_OF = new Map(
  Object.entries(WORDS).flatMap(([category, words]) =>
    words.split(" ").map((word) => [word, category as Category] as const),
  ),
);

/** The longest known word in the title decides, so "Supermarkt-Parkhaus" is not guessed by its shortest part. */
export function categoryOf(title: string): Category | null {
  const words = fold(title).split(/[^a-z]+/);
  let best = "";
  for (const word of words) {
    for (const known of CATEGORY_OF.keys()) {
      const fits =
        word === known ||
        (known.length >= LONG &&
          (word.startsWith(known) || word.endsWith(known)));
      if (fits && known.length > best.length) best = known;
    }
  }
  return CATEGORY_OF.get(best) ?? null;
}
