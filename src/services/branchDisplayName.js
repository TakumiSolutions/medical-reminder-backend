// The branch name as customers see it in WhatsApp messages ("Thank you for shopping with …").
const FULL_NAMES = {
  central: 'Shivam Medical Center, Indira Circle Branch, Rajkot',
  speedwell: 'Shivam Medical Store, Speedwell Branch, Rajkot',
};

/** Full customer-facing name for a branch name (e.g. "Speedwell"); unknown names are returned as they are. */
export function branchDisplayName(name) {
  if (!name) return name;
  return FULL_NAMES[String(name).trim().toLowerCase()] ?? name;
}
