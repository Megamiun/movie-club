import type { ClubMember } from '../api/types'

/** Members whose rating columns a viewer may see: everyone for a signed-in member, only opted-in members for anonymous viewers. */
export function visibleRatingMembers(members: ClubMember[], signedIn: boolean): ClubMember[] {
  return signedIn ? members : members.filter((m) => m.reviewsPublic)
}

export function memberName(members: ClubMember[], memberId: string): string {
  return members.find((m) => m.memberId === memberId)?.name ?? memberId
}

/** Up to 2 letters, one per word (e.g. "Jane Doe" -> "JD") -- for the meetings table's chosen-by badge. */
export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join('')
}
