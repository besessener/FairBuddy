import { defineMessages } from "../lib/i18n/core";

export const messages = defineMessages(
  {
    title: "Join a group",
    invites: "{name} invites you",
    what: "FairBuddy keeps track of who paid for what and shows how to settle up.",
    withEmail: "Continue with email",
    signIn: "I already have an account",
    noAccounts:
      "This version of FairBuddy has no accounts, so nobody can join here.",

    invalidTitle: "This invite no longer works",
    invalidBody: "Ask for a new link.",
    toApp: "To my groups",
    toStart: "To the start",
    failed: "We couldn't load this invite.",

    who: "Who are you in this group?",
    whoHint: "Pick your name and you take over what is already entered for it.",
    new: "I'm new here",
    name: "Your name in this group",
    same: "There is already a {name}. Is that you?",
    isMe: "Yes, that's me",
    choose: "Choose who you are.",
    required: "What should friends call you?",
    length: "A name has at most 40 characters.",
    characters: "This name has characters that don't work here.",
    join: "Join group",
    people: { one: "{count} person", other: "{count} people" },
    joined: "You are in “{group}” now.",
    taken: "Someone just took this spot. Check who you are and try again.",
  },
  {
    title: "Gruppe beitreten",
    invites: "{name} lädt dich ein",
    what: "FairBuddy merkt sich, wer was bezahlt hat, und zeigt, wie ihr das ausgleicht.",
    withEmail: "Mit E-Mail weiter",
    signIn: "Ich habe schon ein Konto",
    noAccounts:
      "Diese Version von FairBuddy hat keine Konten, deshalb kann hier niemand beitreten.",

    invalidTitle: "Diese Einladung gilt nicht mehr",
    invalidBody: "Bitte um einen neuen Link.",
    toApp: "Zu meinen Gruppen",
    toStart: "Zur Startseite",
    failed: "Die Einladung konnte nicht geladen werden.",

    who: "Wer bist du in dieser Gruppe?",
    whoHint:
      "Wähl deinen Namen, dann übernimmst du, was dafür schon eingetragen ist.",
    new: "Ich bin neu hier",
    name: "Dein Name in dieser Gruppe",
    same: "{name} gibt es hier schon. Bist du das?",
    isMe: "Ja, das bin ich",
    choose: "Wähl aus, wer du bist.",
    required: "Wie sollen dich Freunde nennen?",
    length: "Ein Name hat höchstens 40 Zeichen.",
    characters: "Dieser Name enthält Zeichen, die hier nicht gehen.",
    join: "Gruppe beitreten",
    people: { one: "{count} Person", other: "{count} Personen" },
    joined: "Du bist jetzt in „{group}“.",
    taken:
      "Diesen Platz hat gerade jemand übernommen. Schau noch mal, wer du bist.",
  },
);
