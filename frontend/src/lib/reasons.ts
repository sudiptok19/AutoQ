/* Plain-language meaning of every reason code the backend (and the phone's own checks) can return.
   Used by the instruction band: title = what happened, instruction = what to do physically, why = the reason in
   words a floor worker uses. The server's own message stays available as evidence. reasons.test.ts fails if the
   backend can emit a code that has no entry here.
   Tones: block = stop, the item must not move · hold = waiting on a person · prov = not yet confirmed. */

export type ReasonTone = 'block' | 'hold' | 'prov'
export interface ReasonText { tone: ReasonTone; title: string; instruction: string; why: string }

const keepOff = 'Keep it off the truck. Move it to the quarantine cage and call Quality.'
const rescanOnline = 'Unload it and scan it again with the phone online.'

export const REASONS: Record<string, ReasonText> = {
  // Inspection (component vision). Photo-quality problems are recorded as HOLD by the server, not retaken silently.
  SCORE_ABOVE_REJECT: { tone: 'block', title: 'Defect found', instruction: 'Put the part in the red REJECT bin. Don\'t rework it.', why: 'The vision check scored it above the reject limit.' },
  SCORE_ABOVE_HOLD: { tone: 'hold', title: 'Not confident', instruction: 'Put it in the amber HOLD tray.', why: 'The score is between the hold and reject limits. A quality engineer will look at the photo.' },
  IMAGE_QUALITY_BLUR: { tone: 'hold', title: 'Photo too blurry', instruction: 'Put it in the amber HOLD tray.', why: 'The photo was too blurry to judge the part. Hold the part still before the next capture.' },
  IMAGE_QUALITY_GLARE: { tone: 'hold', title: 'Glare on the part', instruction: 'Put it in the amber HOLD tray.', why: 'Light reflected off the part and hid the surface. Tilt the part away from the light next time.' },
  IMAGE_QUALITY_DARK: { tone: 'hold', title: 'Photo too dark', instruction: 'Put it in the amber HOLD tray.', why: 'There wasn\'t enough light to judge the part. Check the station lamp.' },
  IMAGE_QUALITY_RESOLUTION: { tone: 'hold', title: 'Photo too small', instruction: 'Put it in the amber HOLD tray.', why: 'The image had too few pixels to judge the part. Fill the frame with the part.' },
  ALIGNMENT_FAILED: { tone: 'hold', title: 'Part not lined up', instruction: 'Put it in the amber HOLD tray.', why: 'The check couldn\'t line the photo up with the reference part. Place it inside the frame, bore facing up.' },
  MODEL_UNCALIBRATED: { tone: 'hold', title: 'Check not calibrated', instruction: 'Put it in the amber HOLD tray.', why: 'This station\'s vision check isn\'t calibrated yet, so it can\'t pass parts on its own.' },

  // Release rules (containment, sampling, passports)
  CONTAINMENT_ACTIVE: { tone: 'hold', title: 'Held by a change point', instruction: 'Keep it on the held rack. It can move once Quality clears the change point.', why: 'It was made after a recorded change to man, machine, material or method.' },
  INDIVIDUAL_INSPECTION_REQUIRED: { tone: 'hold', title: 'Needs its own inspection', instruction: 'Inspect this unit on its own before packing it.', why: 'A change point requires every unit in this range to be inspected, not sampled.' },
  SAMPLE_INCOMPLETE: { tone: 'hold', title: 'Lot sample not finished', instruction: 'Finish inspecting the lot\'s sample first.', why: 'The lot\'s sample inspections aren\'t complete, so its units can\'t be released yet.' },
  LOT_NOT_FROZEN: { tone: 'hold', title: 'Lot still open', instruction: 'Wait until the lot is closed for sampling.', why: 'Units are released only after the lot\'s quantity is fixed.' },
  UNIT_NOT_PASS: { tone: 'hold', title: 'Not passed', instruction: 'Send it to the inspection station.', why: 'Only parts that passed inspection can be packed or shipped.' },
  UNIT_ON_HOLD: { tone: 'hold', title: 'On hold', instruction: 'Put it back in the amber HOLD tray.', why: 'Quality hasn\'t reviewed it yet.' },
  UNIT_REJECTED: { tone: 'block', title: 'Rejected part', instruction: 'Put it in the red REJECT bin. It can never be packed or shipped.', why: 'It failed inspection.' },
  NO_PASSPORT: { tone: 'hold', title: 'No passport', instruction: 'Send it back to inspection.', why: 'It has no signed inspection passport, so the system can\'t vouch for it.' },
  PASSPORT_HELD: { tone: 'hold', title: 'Passport held', instruction: 'Keep it at the plant on the held rack.', why: 'Its passport is held by a change point or a recall.' },
  PASSPORT_REVOKED: { tone: 'block', title: 'Passport revoked', instruction: keepOff, why: 'Quality revoked this unit\'s passport.' },
  PASSPORT_CHANGED: { tone: 'block', title: 'Passport changed', instruction: keepOff, why: 'The package was signed against a unit passport that has changed since.' },
  QUARANTINED: { tone: 'block', title: 'Recalled', instruction: 'Move it to the quarantine cage.', why: 'A recall covers this item.' },

  // Packing and the dispatch gate
  ALREADY_PACKED: { tone: 'block', title: 'Already packed', instruction: 'Take it out: it belongs to another package.', why: 'A unit can only be in one package.' },
  WRONG_PART: { tone: 'block', title: 'Wrong part', instruction: 'Keep it off the truck and return it to the outbound bay.', why: 'This package holds a different part number from the order.' },
  WRONG_ORDER: { tone: 'block', title: 'Wrong truck', instruction: 'Return it to the outbound bay.', why: 'It belongs to a different order.' },
  ORDER_QTY_EXCEEDED: { tone: 'block', title: 'Order already full', instruction: 'Don\'t load it. Return it to the outbound bay.', why: 'Loading it would ship more units than the order asked for.' },
  QTY_MISMATCH: { tone: 'block', title: 'Truck not fully loaded', instruction: 'Load the remaining crates, or call your supervisor if the order changed.', why: 'The units loaded don\'t match the order quantity.' },
  ALREADY_LOADED: { tone: 'hold', title: 'Already loaded', instruction: 'It\'s already on this truck. Don\'t load it twice.', why: 'This crate was recorded earlier; this scan changed nothing.' },
  PACKAGE_NOT_FOUND: { tone: 'block', title: 'Unknown package', instruction: 'Keep it off the truck and check the label.', why: 'No package with this label exists.' },
  PACKAGE_NOT_SEALED: { tone: 'block', title: 'Not sealed', instruction: 'Send it back to packing to be sealed.', why: 'Only sealed packages can be loaded.' },
  PACKAGE_MOVED: { tone: 'block', title: 'Recorded on another truck', instruction: 'Keep it off this truck and call your supervisor.', why: 'This package is recorded as loaded on a different shipment.' },
  LOADED_PACKAGE_BLOCKED: { tone: 'block', title: 'Loaded crate now blocked', instruction: 'Unload it and move it to the quarantine cage.', why: 'Something changed after it was loaded: a hold, a recall or a seal finding.' },
  SEAL_SUSPICIOUS: { tone: 'block', title: 'Seal looks tampered', instruction: keepOff, why: 'The seal doesn\'t match the seal recorded at packing.' },
  SEAL_NOT_INTACT: { tone: 'block', title: 'Seal not intact', instruction: keepOff, why: 'The last seal check didn\'t find the seal intact.' },
  SEAL_UNVERIFIABLE: { tone: 'hold', title: 'Seal can\'t be checked', instruction: 'Photograph the seal again. If it fails again, call Quality.', why: 'The seal photo was too unclear to compare.' },
  SEAL_RECHECK_REQUIRED: { tone: 'hold', title: 'Seal check needed', instruction: 'Photograph the seal before loading.', why: 'Every crate\'s seal is checked at the dock before it is loaded.' },
  SEAL_RECHECK_EXPIRED: { tone: 'hold', title: 'Seal check too old', instruction: 'Check the seal again before the truck leaves.', why: 'The last seal check is older than the time allowed.' },
  MANIFEST_CLOSED: { tone: 'block', title: 'Truck already closed', instruction: 'Don\'t load it. This truck\'s manifest is closed.', why: 'No crates can be added after the manifest is closed.' },
  EMPTY_MANIFEST: { tone: 'block', title: 'Nothing loaded', instruction: 'Load the crates before closing or departing.', why: 'The manifest has no crates on it.' },
  DEPARTURE_BLOCKED: { tone: 'block', title: 'Truck can\'t leave', instruction: 'Keep the truck at the dock and resolve the items listed.', why: 'Something on the manifest is no longer allowed to ship.' },
  PHYSICAL_TASK_OPEN: { tone: 'hold', title: 'Physical task open', instruction: 'Finish the open task and record it first.', why: 'A crate still has to be unloaded, segregated or checked.' },
  SNAPSHOT_UNSETTLED: { tone: 'hold', title: 'A phone is still offline', instruction: 'Sync the phone and end its offline session, or ask a Quality Manager to recover it.', why: 'A phone may still hold scans that haven\'t reached the server.' },
  PROVISIONAL_PENDING: { tone: 'prov', title: 'Waiting for a phone to sync', instruction: 'Don\'t close the truck until the phone syncs.', why: 'Some loads were recorded offline and aren\'t confirmed yet.' },

  // Offline phone scans, judged when they reach the server
  BLOCKED_ON_DEVICE: { tone: 'block', title: 'Blocked on the phone', instruction: 'Keep it off the truck.', why: 'The phone\'s own check refused this crate.' },
  SNAPSHOT_REQUIRED: { tone: 'block', title: 'No offline authority', instruction: rescanOnline, why: 'The phone recorded this load offline without an order snapshot.' },
  SNAPSHOT_SCOPE_MISMATCH: { tone: 'block', title: 'Wrong phone or truck', instruction: rescanOnline, why: 'The offline snapshot wasn\'t issued to this phone, person and truck.' },
  SNAPSHOT_SIGNATURE_INVALID: { tone: 'block', title: 'Offline authority invalid', instruction: rescanOnline, why: 'The phone\'s saved copy of the order no longer verifies.' },
  SNAPSHOT_RECORD_MISMATCH: { tone: 'block', title: 'Offline authority doesn\'t match', instruction: rescanOnline, why: 'The phone\'s saved copy of the order doesn\'t match the server\'s record.' },
  SNAPSHOT_RECOVERED: { tone: 'block', title: 'Phone declared lost', instruction: 'Unload it. Quality must check the crate physically.', why: 'This phone was recovered as lost, so its offline scans can\'t authorise loads.' },
  SNAPSHOT_SETTLED: { tone: 'block', title: 'Arrived after the session ended', instruction: rescanOnline, why: 'The phone\'s offline session had already been closed when this scan arrived.' },
  SNAPSHOT_EXPIRED_AT_RECEIPT: { tone: 'block', title: 'Offline authority expired', instruction: rescanOnline, why: 'The phone\'s saved copy of the order expired before this scan reached the server.' },
  SNAPSHOT_STALE: { tone: 'hold', title: 'Offline copy out of date', instruction: 'Reconnect and download a fresh snapshot before scanning offline.', why: 'The phone\'s saved copy of the order has expired.' },
  CAPTURE_TIME_INVALID: { tone: 'block', title: 'Impossible scan time', instruction: 'Unload it, check the phone\'s clock, and scan again online.', why: 'The scan claims a time in the future.' },
  CAPTURE_BEFORE_SNAPSHOT: { tone: 'block', title: 'Scanned before authority', instruction: rescanOnline, why: 'The scan\'s time is earlier than the phone\'s copy of the order.' },
  NOT_IN_SNAPSHOT: { tone: 'block', title: 'Not on the offline order', instruction: rescanOnline, why: 'This crate wasn\'t on the copy of the order the phone had.' },
  HELD_AT_SNAPSHOT: { tone: 'block', title: 'Was already held', instruction: rescanOnline, why: 'The crate was held when the phone saved its copy of the order.' },
  CHAIN_VERSION_BELOW_FLOOR: { tone: 'block', title: 'Scanner app outdated', instruction: 'Update the scanner app, then scan again online.', why: 'This phone\'s app version is no longer accepted.' },
  CHAIN_VERSION_BELOW_WRITER: { tone: 'block', title: 'Scanned by an old app version', instruction: 'Check the crate physically and scan again online.', why: 'This scan was recorded by an older app version after the plant upgraded.' },
  CHAIN_VERSION_REGRESSION: { tone: 'block', title: 'Old scanner tab used', instruction: 'Close other scanner tabs and scan again online.', why: 'An older scanner tab recorded this after a newer one.' },

  // Label signatures (AQ1)
  SIG_INVALID: { tone: 'block', title: 'Label altered', instruction: keepOff, why: 'The label was changed after it was printed.' },
  TOKEN_MALFORMED: { tone: 'block', title: 'Not a plant label', instruction: 'Keep it off the truck and check you scanned the crate\'s own label.', why: 'This code isn\'t a label the plant printed.' },
  TOKEN_MISMATCH: { tone: 'block', title: 'Label doesn\'t match', instruction: keepOff, why: 'The label\'s details don\'t match the package on record.' },
  SCHEMA_INVALID: { tone: 'block', title: 'Label unreadable', instruction: 'Keep it off the truck and ask packing to reprint the label.', why: 'The label\'s contents are incomplete or damaged.' },
  VERSION_UNSUPPORTED: { tone: 'block', title: 'Label format not accepted', instruction: 'Keep it off the truck and ask packing to reprint the label.', why: 'The label uses a format this system doesn\'t accept.' },
  KEY_UNKNOWN: { tone: 'block', title: 'Signed by an unknown key', instruction: keepOff, why: 'The label wasn\'t signed with one of the plant\'s keys.' },
  KEY_REVOKED: { tone: 'block', title: 'Signing key withdrawn', instruction: keepOff, why: 'The key that signed this label has been withdrawn.' },
  KEY_EXPIRED: { tone: 'block', title: 'Signing key not valid then', instruction: keepOff, why: 'The label was signed outside its key\'s valid period.' },
  ISSUED_IN_FUTURE: { tone: 'block', title: 'Phone clock looks wrong', instruction: 'Check the phone\'s date and time, then scan again.', why: 'The label appears to be signed after the phone\'s current time.' },

  VALIDATION: { tone: 'hold', title: 'Not accepted', instruction: 'Check what was entered and try again.', why: 'The server couldn\'t accept the request as sent.' },
}

/** Meaning of a reason. An unknown code fails closed: treat the item as stopped and show the server's own words. */
export function describeReason(code: string, serverMessage?: string): ReasonText {
  return REASONS[code] ?? { tone: 'block', title: 'Not allowed', instruction: 'Leave it where it is and call your supervisor.', why: serverMessage || `The system refused it (${code}).` }
}

/** The band for a set of reasons: the most severe tone wins, and its first reason leads. */
export function leadReason(reasons: { code: string; message?: string }[]): ReasonText | null {
  if (!reasons.length) return null
  const rank: Record<ReasonTone, number> = { block: 0, hold: 1, prov: 2 }
  return reasons.map(r => describeReason(r.code, r.message)).sort((a, b) => rank[a.tone] - rank[b.tone])[0]
}
