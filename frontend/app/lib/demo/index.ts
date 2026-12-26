import type {
  Category,
  Entry,
  EntryInput,
  Group,
  IsoDate,
  Member,
  MemberId,
  PaymentDetails,
  Profile,
  Rule,
  RuleTemplate,
  Ulid,
} from "../client";
import type { Database } from "../data/database";
import { countEntry, newEntry, record } from "../data/rules";
import type { TrialOptions } from "../data/trial";
import { putGroup } from "../data/trialGroup";
import { toBase32 } from "../domain/ids";
import { occurrence, occurrenceId } from "../domain/schedule";
import { currentLanguage } from "../prefs";

// Invented people. "Today" is always the same day, so pictures and tests always show the same.

const GERMAN: Record<string, string> = {
  "Weekend in Lisbon": "Wochenende in Lissabon",
  Flights: "Flüge",
  "Four seats, hand luggage only": "Vier Plätze, nur Handgepäck",
  "Travel insurance": "Reiseversicherung",
  "Apartment in Alfama": "Wohnung in der Alfama",
  "Taxi from the airport": "Taxi vom Flughafen",
  Groceries: "Einkauf",
  "Tram day tickets": "Tageskarten für die Tram",
  "Boat tour": "Bootstour",
  "Dinner at the harbour": "Abendessen am Hafen",
  "Tip included": "Trinkgeld inklusive",
  "Grilled fish": "Gegrillter Fisch",
  "Seafood rice": "Reis mit Meeresfrüchten",
  "Vegetable curry": "Gemüsecurry",
  Wine: "Wein",
  "Bread and olives": "Brot und Oliven",
  "Castle tickets": "Eintritt Burg",
  "Deposit returned": "Kaution zurück",
  "Flat 12": "WG 12",
  Rent: "Miete",
};
/** In the language of the reader when the example is made. Amounts and ids are the same in both. */
const say = (text: string) =>
  currentLanguage() === "de" ? (GERMAN[text] ?? text) : text;

function translated<E extends Pick<EntryInput, "title" | "note" | "split">>(
  input: E,
): E {
  const { title, note, split } = input;
  const items =
    split.mode === "items"
      ? split.items.map((item) => ({ ...item, name: say(item.name) }))
      : [];
  return {
    ...input,
    title: say(title),
    note: say(note),
    split: split.mode === "items" ? { ...split, items } : split,
  };
}

export const DEMO_GROUP = "01JGDEM0GR0VP0000000000000";
export const DEMO_ENTRY = "01JGDEM0E00000000000000001";
export const DEMO_FLAT = "01JGDEM0F1AT00000000000000";
const DEMO_NOW = Date.parse("2026-06-15T18:00:00Z");

export const demoClock = () => DEMO_NOW;

const ADA = "01JGDEM0MEMBER0000000000A0";
const BEN = "01JGDEM0MEMBER0000000000B0";
const MIA = "01JGDEM0MEMBER0000000000C0";
const JONAS = "01JGDEM0MEMBER0000000000D0";
const FLAT_ADA = "01JGDEM0F1ATMATE00000000A0";
const FLAT_BEN = "01JGDEM0F1ATMATE00000000B0";
const FLAT_JONAS = "01JGDEM0F1ATMATE00000000D0";
const RENT = "01JGDEM0RENT00000000000000";

export const DEMO_PROFILE: Profile = {
  name: "Ada",
  emoji: "🦊",
  color: "sky",
  imageId: null,
  currency: "EUR",
  hidden: [],
};

const MIA_DETAILS: PaymentDetails = {
  paypal: null,
  bank: {
    name: "Mia Example",
    iban: "DE89370400440532013000",
    bic: null,
    updatedAt: "2026-05-02T09:12:00Z",
    changed: false,
  },
  other: null,
};
export const demoOptions: TrialOptions = { payment: { [MIA]: MIA_DETAILS } };

/** The same id every time, with the time in front and the number at the end. */
function idAt(at: string, number: number): Ulid {
  return `${toBase32(BigInt(Date.parse(at)), 10)}DEM0${toBase32(BigInt(number), 12)}`;
}

function person(
  id: MemberId,
  name: string,
  emoji: string | null,
  color: Member["color"],
  personId: string | null,
): Member {
  return {
    id,
    name,
    emoji,
    color,
    imageId: null,
    account: personId !== null,
    owner: name === "Ada",
    archived: false,
    personId,
    balance: 0,
    used: false,
  };
}

const ada = (id: MemberId) =>
  person(id, "Ada", "🦊", "sky", "a000000000000001");
const ben = (id: MemberId) =>
  person(id, "Ben", "🐻", "coral", "b000000000000002");

function group(
  look: Pick<Group, "id" | "name" | "emoji" | "color">,
  members: Member[],
  createdAt: string,
): Group {
  const [first] = members;
  return {
    ...look,
    imageId: null,
    imageUrl: null,
    currency: "EUR",
    defaultSplit: { mode: "equal" },
    me: first?.id ?? "",
    members,
    entryCount: 0,
    ruleCount: 0,
    version: 1,
    revision: 1,
    activityCount: 1,
    lastActivityAt: createdAt,
    lastActivityId: idAt(createdAt, 0),
    unread: 0,
    toConfirm: 0,
    pinned: false,
    archived: false,
    muted: false,
    createdAt,
  };
}

interface Written {
  /** Who added it. Null: a rule. */
  by: MemberId | null;
  at: string;
  input: EntryInput;
  change?: Partial<Entry>;
}

const everyone = [ADA, BEN, MIA, JONAS];

function expense(
  title: string,
  category: Category,
  date: IsoDate,
  amount: number,
  payer: MemberId,
  change: Partial<EntryInput> = {},
): EntryInput {
  return {
    kind: "expense",
    title,
    category,
    note: "",
    date,
    amount,
    currency: "EUR",
    rate: null,
    baseAmount: amount,
    payers: { [payer]: amount },
    split: { mode: "equal", members: everyone },
    method: null,
    ...change,
  };
}

function payment(
  from: MemberId,
  to: MemberId,
  date: IsoDate,
  amount: number,
  method: EntryInput["method"],
): EntryInput {
  return {
    ...expense("", "other", date, amount, from),
    kind: "payment",
    category: null,
    split: { mode: "exact", values: { [to]: amount } },
    method,
  };
}

const LISBON: Written[] = [
  {
    by: MIA,
    at: "2026-06-02T19:20:00Z",
    input: expense("Flights", "transport", "2026-06-02", 51_600, MIA, {
      note: "Four seats, hand luggage only",
    }),
  },
  {
    by: ADA,
    at: "2026-06-03T08:05:00Z",
    input: expense("Travel insurance", "other", "2026-06-03", 3_890, ADA),
  },
  {
    by: BEN,
    at: "2026-06-05T20:41:00Z",
    input: expense("Apartment in Alfama", "lodging", "2026-06-11", 42_000, BEN),
  },
  {
    by: BEN,
    at: "2026-06-11T14:30:00Z",
    input: expense(
      "Taxi from the airport",
      "transport",
      "2026-06-11",
      1_850,
      BEN,
    ),
  },
  {
    by: ADA,
    at: "2026-06-11T17:12:00Z",
    input: expense("Groceries", "groceries", "2026-06-11", 5_437, JONAS),
  },
  {
    by: ADA,
    at: "2026-06-12T09:48:00Z",
    input: expense("Pastéis de nata", "food", "2026-06-12", 1_120, ADA, {
      split: {
        mode: "shares",
        values: { [ADA]: 2, [BEN]: 3, [MIA]: 1, [JONAS]: 2 },
      },
    }),
  },
  {
    by: MIA,
    at: "2026-06-12T13:26:00Z",
    input: expense("Tram day tickets", "transport", "2026-06-12", 2_720, MIA),
  },
  {
    by: ADA,
    at: "2026-06-12T15:03:00Z",
    input: expense("Boat tour", "activities", "2026-06-12", 12_000, ADA, {
      currency: "USD",
      rate: "0.8745",
      baseAmount: 10_494,
    }),
  },
  {
    by: MIA,
    at: "2026-06-12T22:18:00Z",
    input: expense("Dinner at the harbour", "food", "2026-06-12", 11_800, MIA, {
      note: "Tip included",
      split: {
        mode: "items",
        members: everyone,
        items: [
          { name: "Grilled fish", price: 3_800, units: { [ADA]: 1, [MIA]: 1 } },
          { name: "Seafood rice", price: 2_950, units: { [BEN]: 1 } },
          { name: "Vegetable curry", price: 1_450, units: { [JONAS]: 1 } },
          {
            name: "Wine",
            price: 1_800,
            units: { [ADA]: 1, [BEN]: 2, [MIA]: 1 },
          },
          { name: "Bread and olives", price: 800, units: {} },
        ],
      },
    }),
  },
  {
    by: ADA,
    at: "2026-06-13T12:37:00Z",
    input: expense("Castle tickets", "activities", "2026-06-13", 6_000, JONAS),
  },
  {
    by: BEN,
    at: "2026-06-13T18:55:00Z",
    input: {
      ...expense("Deposit returned", "lodging", "2026-06-13", 4_000, BEN),
      kind: "refund",
    },
  },
  {
    by: ADA,
    at: "2026-06-14T10:02:00Z",
    input: payment(JONAS, ADA, "2026-06-14", 2_500, "cash"),
    change: { confirmed: true },
  },
  {
    by: ADA,
    at: "2026-06-14T19:31:00Z",
    input: expense("Souvenirs", "gifts", "2026-06-14", 3_350, ADA, {
      split: { mode: "equal", members: [ADA, JONAS] },
    }),
  },
  {
    by: BEN,
    at: "2026-06-15T16:44:00Z",
    input: payment(BEN, ADA, "2026-06-15", 2_000, "paypal"),
  },
];

const RENT_TEMPLATE: RuleTemplate = {
  title: "Rent",
  note: "",
  category: "home",
  amount: 126_000,
  payers: { [FLAT_BEN]: 126_000 },
  split: { mode: "equal", members: [FLAT_ADA, FLAT_BEN, FLAT_JONAS] },
};
const RENT_RULE: Rule = {
  id: RENT,
  version: 2,
  every: "month",
  start: "2026-04-01",
  end: null,
  next: "2026-06-01",
  status: "paused",
  reason: null,
  template: RENT_TEMPLATE,
};

function rent(number: number): Written {
  const date = occurrence(RENT_RULE.start, "month", number);
  return {
    by: null,
    at: `${date}T00:05:00Z`,
    input: {
      ...expense("Rent", "home", date, RENT_TEMPLATE.amount, FLAT_BEN),
      ...RENT_TEMPLATE,
    },
    change: { ruleId: RENT, id: occurrenceId(RENT, number, date) },
  };
}

const FLAT: Written[] = [
  rent(0),
  rent(1),
  ...[FLAT_ADA, FLAT_JONAS].map((from, index) => ({
    by: FLAT_BEN,
    at: `2026-05-0${index + 3}T18:20:00Z`,
    input: payment(from, FLAT_BEN, `2026-05-0${index + 3}`, 84_000, "bank"),
  })),
];

/** Lets the people write their entries one after the other. */
function play(start: Group, written: Written[], prefix: number) {
  const entries: Entry[] = [];
  let current = start;
  written.forEach(({ by, at, input, change }, index) => {
    // The confirmation depends on who writes it down.
    const writer = { ...current, me: by ?? current.me };
    const isDinner = input.split.mode === "items";
    const id = isDinner ? DEMO_ENTRY : idAt(at, prefix + index);
    const entry: Entry = {
      ...newEntry(translated(input), change?.id ?? id, writer, at),
      ...(by === null && { createdBy: null }),
      ...change,
    };
    entries.push(entry);
    current = record(countEntry(current, null, entry), at);
  });
  return { group: current, entries };
}

export function demoGroups() {
  const lisbon = play(
    group(
      {
        id: DEMO_GROUP,
        name: say("Weekend in Lisbon"),
        emoji: "🏖️",
        color: "coral",
      },
      [
        ada(ADA),
        ben(BEN),
        person(MIA, "Mia", "🦉", "lilac", "c000000000000003"),
        person(JONAS, "Jonas", null, "mint", null),
      ],
      "2026-06-01T17:30:00Z",
    ),
    LISBON,
    100,
  );
  const flat = play(
    group(
      { id: DEMO_FLAT, name: say("Flat 12"), emoji: "🏠", color: "sand" },
      [
        ada(FLAT_ADA),
        ben(FLAT_BEN),
        person(FLAT_JONAS, "Jonas", null, "mint", null),
      ],
      "2026-03-28T10:00:00Z",
    ),
    FLAT,
    200,
  );
  return [
    {
      ...lisbon,
      group: { ...lisbon.group, unread: 1 }, // Ben's payment
      rules: [] as Rule[],
    },
    {
      ...flat,
      group: { ...flat.group, ruleCount: 1, version: 3 },
      rules: [{ ...RENT_RULE, template: translated(RENT_TEMPLATE) }],
    },
  ];
}

/** Fills an empty database for a `TrialApi`. */
export async function fillDemo(database: Database): Promise<void> {
  await database.transact(
    ["kv", "groups", "entries", "rules", "activity"],
    async (transaction) => {
      transaction.put("kv", "profile", DEMO_PROFILE);
      for (const made of demoGroups()) {
        putGroup(transaction, made, (at, index) => idAt(at, 300 + index));
      }
    },
  );
}
