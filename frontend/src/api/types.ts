export interface Member {
  id: string
  name: string
  username: string
  email: string
  isSiteAdmin: boolean
  photoUrl: string | null
}

export interface AdminUser {
  id: string
  name: string
  username: string
  email: string
  isSiteAdmin: boolean
}

export interface AdminMediaItem {
  id: string
  type: 'MOVIE' | 'SERIES' | 'EPISODE'
  imdbId: string
  tmdbId: string | null
  title: string
  year: number | null
  posterUrl: string | null
  imdbRating: string | null
}

export interface AuthResponse {
  token: string
  member: Member
}

export interface Club {
  id: string
  name: string
}

export interface ClubMember {
  memberId: string
  name: string
  role: string
  rotationOrder: number
  color: string | null
  photoUrl: string | null
  reviewsPublic: boolean
  watchlistPublic: boolean
}

export interface MemberSummary {
  id: string
  name: string
  email: string
  photoUrl: string | null
}

export interface TmdbSearchResult {
  tmdbId: string
  title: string
  originalTitle: string
  year: number | null
  posterUrl: string | null
}

export interface EpisodeSearchSeriesTitle {
  originalTitle: string
  originalLanguage: string | null
  translations: Translation[]
  customTitle: string | null
  displayTitlePreference: DisplayTitlePreference
  displayLanguageCode: string | null
}

export interface EpisodeSearchResult {
  episodeId: string
  seasonId: string
  series: EpisodeSearchSeriesTitle
  seasonNumber: number
  episodeNumber: number
  episodeTitle: string | null
}

export interface ClubDetail {
  id: string
  name: string
  preferredLanguages: string[]
  ignoredLanguages: string[]
  members: ClubMember[]
  isPubliclyViewable: boolean
}

export interface RatingOption {
  id: string
  label: string
  position: number
  color: string
  emoji?: string | null
}

export interface RatingScale {
  id: string
  type: string
  options: RatingOption[]
}

export interface Meeting {
  id: string
  clubId: string
  date: string
  assignedMemberId: string | null
}

export interface MeetingMoviePick {
  movie: Movie
  reviews: MovieReview[]
}

export interface MeetingEpisodePick {
  episode: Episode
  reviews: EpisodeReview[]
  series: Series | null
}

export interface MeetingWithPicks extends Meeting {
  movies: MeetingMoviePick[]
  episodes: MeetingEpisodePick[]
}

export interface PublicMember {
  id: string
  name: string
  color: string | null
}

export interface PublicClub {
  id: string
  name: string
  preferredLanguages: string[]
  ignoredLanguages: string[]
  ratingScales: RatingScale[]
}

export interface PublicMeeting {
  id: string
  date: string
  movies: MeetingMoviePick[]
  episodes: MeetingEpisodePick[]
}

export interface PublicMeetingsBundle {
  members: PublicMember[]
  meetings: PublicMeeting[]
}

export interface PublicWatchlistBundle {
  members: PublicMember[]
  entries: WatchlistEntry[]
}

export type PublicSeries = Omit<Series, 'clubId' | 'posterS3Key'>

export interface PublicSeriesBundle {
  members: PublicMember[]
  series: PublicSeries[]
}

export interface PublicSeriesDetail {
  members: PublicMember[]
  series: PublicSeries
  seasons: Season[]
  reviews: SeriesReview[]
}

export interface PublicSeasonDetail {
  members: PublicMember[]
  season: Season
  siblings: Season[]
  episodes: MeetingEpisodePick[]
  reviews: SeasonReview[]
}

export interface Translation {
  languageCode: string
  countryCode: string
  englishName: string
  title: string
}

export type DisplayTitlePreference = 'ORIGINAL' | 'CUSTOM' | 'LANGUAGE'

export interface Movie {
  id: string
  meetingId: string
  chosenById: string
  imdbId: string
  tmdbId: string | null
  originalTitle: string
  originalLanguage: string | null
  translations: Translation[]
  customTitle: string | null
  displayTitlePreference: DisplayTitlePreference
  displayLanguageCode: string | null
  year: number | null
  director: string | null
  directorImdbId: string | null
  runtimeMinutes: number | null
  genre: string[] | null
  originCountry: string[] | null
  productionCountries: string[] | null
  imdbRating: string | null
  posterS3Key: string | null
  posterUrl: string | null
  watchLink: string | null
  mediaItemId: string | null
}

export interface MovieReview {
  movieId: string
  memberId: string
  qualityOptionId: string | null
  sentimentOptionId: string | null
  comment: string | null
}

export interface SeriesCatalog {
  id: string
  imdbId: string
  tmdbId: string | null
  originalTitle: string
  originalLanguage: string | null
  translations: Translation[]
  year: number | null
  genre: string[] | null
  originCountry: string[] | null
  productionCountries: string[] | null
  imdbRating: string | null
  creator: string | null
  posterUrl: string | null
  status: string | null
  mediaItemId: string | null
}

export interface Series {
  id: string
  globalSeriesId: string
  clubId: string
  chosenById: string
  imdbId: string
  tmdbId: string | null
  originalTitle: string
  originalLanguage: string | null
  translations: Translation[]
  customTitle: string | null
  displayTitlePreference: DisplayTitlePreference
  displayLanguageCode: string | null
  year: number | null
  genre: string[] | null
  originCountry: string[] | null
  productionCountries: string[] | null
  imdbRating: string | null
  creator: string | null
  posterS3Key: string | null
  posterUrl: string | null
  mediaItemId: string | null
}

export interface Season {
  id: string
  seriesId: string
  number: number
  title: string | null
}

export interface Episode {
  id: string
  seasonId: string
  number: number
  title: string | null
  airDate: string | null
  overview: string | null
  runtimeMinutes: number | null
  director: string | null
  directorImdbId: string | null
  imdbId: string | null
  imdbRating: string | null
  mediaItemId: string | null
}

export interface SeriesReview {
  seriesId: string
  memberId: string
  qualityOptionId: string | null
  sentimentOptionId: string | null
  comment: string | null
}

export interface SeasonReview {
  seasonId: string
  memberId: string
  qualityOptionId: string | null
  sentimentOptionId: string | null
  comment: string | null
}

export interface EpisodeReview {
  episodeId: string
  memberId: string
  qualityOptionId: string | null
  sentimentOptionId: string | null
  comment: string | null
}

export interface MediaItem {
  id: string
  type: 'MOVIE' | 'SERIES' | 'EPISODE'
  imdbId: string
  title: string
  tmdbId: string | null
  year: number | null
  posterUrl: string | null
  imdbRating: string | null
}

export interface WatchlistEntry {
  id: string
  clubId: string
  memberId: string
  mediaItemId: string
  type: 'MOVIE' | 'SERIES' | 'EPISODE'
  title: string
  imdbId: string
  year: number | null
  posterUrl: string | null
  imdbRating: string | null
  /** Sourced from the catalog row, not the WatchlistEntries/MediaItem join -- null when that row doesn't exist.
   * No `customTitle`/`displayTitlePreference`/`displayLanguageCode` (unlike `Movie`/`Series`), so title always
   * resolves as `ORIGINAL`. */
  originalLanguage: string | null
  translations: Translation[]
  position: number
}

export interface ImportRowIssue {
  row: number
  reason: string
}

export interface ImportResult {
  clubId: string
  type: string
  created: number
  updated: number
  skipped: ImportRowIssue[]
  warnings: ImportRowIssue[]
}

export type ImportType = 'movies' | 'series' | 'reserve' | 'comments'

export interface ImportMemberMapping {
  choiceInitial: string
  csvDisplayName: string
  memberId: string
}

/** Same raw title fields as other movie references, minus `translations` (backfilled lazily via
 * `useTranslations` only when rendered), so a highlight's title resolves through `resolveTitle` like every
 * other movie title instead of ignoring the club's language preferences. */
export interface MovieHighlight {
  movieId: string
  originalTitle: string
  originalLanguage: string | null
  customTitle: string | null
  displayTitlePreference: DisplayTitlePreference
  displayLanguageCode: string | null
  detail: string | null
}

/** One category's slice of a dashboard distribution (a genre, a country, a release year, a rating option, an
 * IMDb band) -- [movies] backs each chart's optional drill-down, see `DashboardStats` on the backend. */
export interface Bucket {
  label: string
  count: number
  movies: MovieHighlight[]
}

export interface MemberProfile {
  memberId: string
  displayName: string
  color: string | null
  topQualityMovies: MovieHighlight[]
  bottomQualityMovies: MovieHighlight[]
  mostPickedGenres: string[]
  bestLikedGenres: string[]
}

export interface UnanimousPick {
  movie: MovieHighlight
  raterCount: number
}

export interface DashboardStats {
  movieCount: number
  totalRuntimeMinutes: number
  averageRuntimeMinutes: number | null
  longestMovies: MovieHighlight[]
  shortestMovies: MovieHighlight[]
  genreCounts: Bucket[]
  countryCounts: Bucket[]
  releaseYearBuckets: Bucket[]
  qualityDistribution: Bucket[]
  sentimentDistribution: Bucket[]
  imdbBuckets: Bucket[]
  averageImdbRating: number | null
  highestImdbMovies: MovieHighlight[]
  lowestImdbMovies: MovieHighlight[]
  memberProfiles: MemberProfile[]
  unanimousTopPicks: UnanimousPick[]
}
