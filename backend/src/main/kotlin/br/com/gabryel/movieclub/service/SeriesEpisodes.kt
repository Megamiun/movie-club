package br.com.gabryel.movieclub.service

import br.com.gabryel.movieclub.db.repositories.dto.EpisodeRow
import br.com.gabryel.movieclub.db.repositories.dto.SeasonRow
import br.com.gabryel.movieclub.db.repositories.dto.SeriesCatalogRow
import kotlin.uuid.Uuid

data class SeriesEpisodes(
    val series: SeriesCatalogRow,
    val seasons: List<SeasonRow>,
    val episodesBySeason: Map<Uuid, List<EpisodeRow>>,
)
