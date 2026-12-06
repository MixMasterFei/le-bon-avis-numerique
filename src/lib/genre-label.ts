/**
 * French display label for a stored genre. Series imported from the movie
 * database keep its English TV genres (« Kids » on 275 rows, « Action &
 * Adventure » on 323, « Soap », « Reality »…, 6 Dec 2026). The stored value
 * stays as it is (filters and genre links match on it); only what a reader
 * sees, and the fiche's JSON-LD `genre`, is translated.
 */
const FRENCH_GENRES: Record<string, string> = {
  "Action & Adventure": "Action & Aventure",
  "Sci-Fi & Fantasy": "Science-Fiction & Fantastique",
  "War & Politics": "Guerre & Politique",
  Kids: "Enfants",
  Soap: "Feuilleton",
  Talk: "Talk-show",
  Reality: "Téléréalité",
  News: "Actualités",
  Drama: "Drame",
  Comedy: "Comédie",
  Mystery: "Mystère",
  Family: "Familial",
  Documentary: "Documentaire",
  Fantasy: "Fantastique",
  Adventure: "Aventure",
  History: "Histoire",
  Horror: "Horreur",
  Music: "Musique",
  Romance: "Romance",
  "Science Fiction": "Science-Fiction",
  Thriller: "Thriller",
  War: "Guerre",
}

export function frenchGenreLabel(genre: string): string {
  return FRENCH_GENRES[genre] ?? genre
}

/** Translated and de-duplicated (« Comedy » + « Comédie » → one « Comédie »). */
export function frenchGenres(genres: readonly string[]): string[] {
  return [...new Set(genres.map(frenchGenreLabel))]
}
