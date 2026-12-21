export type NotificationResolution = "regularized" | "date_changed" | null;

// Preserve the stored message, including historical notifications; format calendar dates only.
export function formatNotificationMessage(message: string, eventType: string): string {
  if (!["membership_expiring", "membership_expired"].includes(eventType)) return message;
  return message.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (original, year, month, day) => {
    const date = new Date(original + "T00:00:00Z");
    return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== original
      ? original : day + "/" + month + "/" + year;
  });
}
export function resolutionLabel(resolution: NotificationResolution) {
  return resolution === "regularized" ? "Resuelta" : resolution === "date_changed" ? "Fecha actualizada" : null;
}
