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
  director?: string | null
  creator?: string | null
}

/** A result offered before anything is typed, under a heading. */
export interface TmdbSuggestion extends TmdbSearchResult {
  group: string
}

interface EpisodeSearchSeriesTitle {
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

export interface PlannedMeeting {
  date: string
  assignedMemberId: string
}

export interface ExistingMeeting {
  date: string
  assignedMemberId: string | null
  placement: 'BEFORE' | 'WITHIN' | 'SKIPPED' | 'AFTER'
}

export interface MeetingPlan {
  meetings: PlannedMeeting[]
  existing: ExistingMeeting[]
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

export interface SeasonEpisodes {
  season: Season
  episodes: Episode[]
}

export interface SeriesEpisodes {
  series: SeriesCatalog
  seasons: SeasonEpisodes[]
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
  tmdbId: string | null
  year: number | null
  posterUrl: string | null
  imdbRating: string | null
  /** Sourced from the catalog row, not the WatchlistEntries/MediaItem join -- null when that row doesn't exist.
   * No `customTitle`/`displayTitlePreference`/`displayLanguageCode` (unlike `Movie`/`Series`), so title always
   * resolves as `ORIGINAL`. */
  originalLanguage: string | null
  translations: Translation[]
  originCountry: string[] | null
  position: number
}

/** Movie reference without `translations`, which the frontend backfills when it renders the title. */
export interface MovieHighlight {
  movieId: string
  originalTitle: string
  originalLanguage: string | null
  customTitle: string | null
  displayTitlePreference: DisplayTitlePreference
  displayLanguageCode: string | null
  chosenById: string | null
  detail: string | null
}

/** One category's slice of a dashboard distribution (a genre, a country, a release year, a rating option, an
 * IMDb band) -- [movies] backs each chart's optional drill-down, see `DashboardStats` on the backend. */
export interface ChooserCount {
  memberId: string
  count: number
}

export interface Bucket {
  label: string
  count: number
  movies: MovieHighlight[]
  chooserCounts: ChooserCount[]
}

export interface MemberProfile {
  memberId: string
  displayName: string
  color: string | null
  photoUrl: string | null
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
  chosenMovieCount: number | null
  chosenRuntimeMinutes: number | null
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

export interface RankedMovie {
  movieId: string
  position: number | null
  originalTitle: string
  originalLanguage: string | null
  year: number | null
  director: string | null
  imdbId: string
  posterUrl: string | null
  translations: Translation[]
  qualityOptionId: string | null
  sentimentOptionId: string | null
}

/** Without `translations`, which the frontend backfills for the titles that need them. */
export interface WrappedMovie {
  id: string
  meetingId: string
  chosenById: string
  originalTitle: string
  originalLanguage: string | null
  customTitle: string | null
  displayTitlePreference: DisplayTitlePreference
  displayLanguageCode: string | null
  year?: number
  director?: string
  runtimeMinutes?: number
  imdbRating?: number
  posterUrl?: string
}

export interface WrappedRating {
  qualityOptionId?: string
  sentimentOptionId?: string
}

export interface WatchedMovie {
  movieId: string
  rating: WrappedRating
  month: number
}

export interface LabelCount {
  label: string
  count: number
}

export interface GenreCount extends LabelCount {
  leaningMemberId: string
  /** 0 when that member picked no more than their share of the genre, 1 when they picked all of it. */
  lean: number
}

export interface OptionCount {
  optionId: string
  count: number
}

export interface WrappedCompanion {
  memberId: string
  closeness: number
  ownPicksRated: number
  ownPicksLiked: number
  theirPicksRated: number
  theirPicksLiked: number
}

export interface WrappedSplit {
  movieId: string
  companionId: string
  ownRating: WrappedRating
  companionRating: WrappedRating
}

export interface WrappedYearSummary {
  year: number
  movieCount: number
  runtimeMinutes: number
  quality: OptionCount[]
  sentiment: OptionCount[]
  averagePickYear?: number
  signatureGenre?: string
  countries: LabelCount[]
  directorName?: string
  directorMovieCount?: number
  widestSplit?: WrappedSplit
  perfectMatchIds: string[]
  topMovieId?: string
  bottomMovieId?: string
}

export type PersonalityType =
  | 'ALL_OR_NOTHING'
  | 'YES_OR_NO'
  | 'SUPERFAN'
  | 'ENTHUSIAST'
  | 'TOUGH_CROWD'
  | 'HEAD_OVER_HEART'
  | 'DIPLOMAT'
  | 'FAIR_JUDGE'

/** One member's year. The API omits empty sections, so everything optional here is a scene that may not exist. */
export interface WrappedStats {
  movies: WrappedMovie[]
  unratedMovieIds: string[]
  totals: {
    movieCount: number
    runtimeMinutes: number
    previousMovieCount?: number
    longestMovieId?: string
    shortestMovieId?: string
    busiestMonth?: number
    busiestMonthCount?: number
  }
  ratingHabits: { quality: OptionCount[]; sentiment: OptionCount[] }
  moods?: {
    months: { month: number; movieCount: number; averageScore: number }[]
    /** The longest run of liked movies, in the order they were watched. */
    streakMovieIds: string[]
  }
  /** `milestoneIds` split the picks into quarters by release year, oldest first: five of them, or fewer with few picks. */
  era?: { averageYear: number; decades: LabelCount[]; milestoneIds: string[] }
  passport?: { countries: LabelCount[]; newCountries: string[] }
  /** `earlierMovieIds` are from earlier years. Both lists go best first. */
  director?: { name: string; movieIds: string[]; earlierMovieIds: string[] }
  taste?: {
    pickCount: number
    genres: GenreCount[]
    signatureGenre?: GenreCount
    lovedGenre?: string
    leastLovedGenre?: string
  }
  headVsHeartMovieId?: string
  championedMovieId?: string
  dismissedMovieId?: string
  hitMovieId?: string
  flopMovieId?: string
  companions: WrappedCompanion[]
  splits: WrappedSplit[]
  perfectMatchIds: string[]
  personality?: { type: PersonalityType; high: number; middle: number; low: number }
  /** The year's movies the member placed in their ranking by hand, best first. Only those can be in the lists below. */
  placedMovieIds: string[]
  topMovieIds: string[]
  /** Worst first. */
  bottomMovieIds: string[]
  /** Every movie the member rated, in the order they were watched. */
  watched: WatchedMovie[]
  /** The earlier years, oldest first. */
  history: WrappedYearSummary[]
}
