/**
 * The participle after a catalogue count: « 980 séries analysées »,
 * « 1 film analysé », « 8 912 films analysés ». The /series header used to
 * read « séries analysés ».
 */
export function analysedParticiple(count: number, feminine = false): string {
  return `analysé${feminine ? "e" : ""}${count === 1 ? "" : "s"}`
}
