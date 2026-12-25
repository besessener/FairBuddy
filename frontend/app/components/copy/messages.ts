import { defineMessages } from "../../lib/i18n/core";

export const messages = defineMessages(
  {
    copyLabel: "Copy: {label}",
    copyFailed: "Copying is not allowed here. Select the text instead.",
    larger: "Larger",
    scanHint: "Hard to scan? Turn up the brightness.",
    qrFailed: "The QR code could not be made.",
  },
  {
    copyLabel: "Kopieren: {label}",
    copyFailed:
      "Kopieren ist hier nicht erlaubt. Markiere stattdessen den Text.",
    larger: "Größer",
    scanHint: "Schwer zu scannen? Mach den Bildschirm heller.",
    qrFailed: "Der QR-Code konnte nicht erstellt werden.",
  },
);
