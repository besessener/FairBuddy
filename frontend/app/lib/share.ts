export interface Shared {
  title?: string;
  text?: string;
  url?: string;
}

/** Whether the device has a share sheet. Else the button says "Copy". */
export function hasShareSheet(): boolean {
  return "share" in navigator;
}

/** Opens the share sheet, or copies where there is none. "stopped": closed without choosing anything. */
export async function shareOrCopy(
  shared: Shared,
): Promise<"shared" | "copied" | "stopped" | "failed"> {
  if (hasShareSheet()) {
    try {
      await navigator.share(shared);
      return "shared";
    } catch (error) {
      if ((error as Error).name === "AbortError") return "stopped";
    }
  }
  try {
    const text = [shared.text, shared.url].filter(Boolean).join("\n");
    await navigator.clipboard.writeText(text);
    return "copied";
  } catch {
    return "failed";
  }
}

/** A name every system accepts. */
export function fileName(name: string, extension: string): string {
  const plain = name
    .replace(/[\\/:*?"<>|\p{Cc}]+/gu, " ")
    .replace(/\s+/g, " ")
    .replace(/^[ .]+|[ .]+$/g, "");
  return `${plain || "FairBuddy"}.${extension}`;
}

export function download(content: Blob, name: string): void {
  const url = URL.createObjectURL(content);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  // The browser reads the address after the click.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** A picture for another app, or a download where files cannot be shared. */
export async function sharePicture(picture: Blob, name: string): Promise<void> {
  const files = [new File([picture], name, { type: picture.type })];
  if (hasShareSheet() && navigator.canShare?.({ files })) {
    try {
      return await navigator.share({ files });
    } catch (error) {
      if ((error as Error).name === "AbortError") return;
    }
  }
  download(picture, name);
}
