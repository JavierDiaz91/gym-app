export function createMemberQr(gymId: number, memberId: number): string {
  return `KIVRA:MEMBER:${gymId}:${memberId}`;
}

export function parseMemberQr(value: string) {
  const match = /^KIVRA:MEMBER:([1-9]\d*):([1-9]\d*)$/.exec(
    value.trim()
  );

  if (!match) return null;

  const gymId = Number(match[1]);
  const memberId = Number(match[2]);

  if (
    !Number.isSafeInteger(gymId) ||
    !Number.isSafeInteger(memberId)
  ) {
    return null;
  }

  return { gymId, memberId };
}