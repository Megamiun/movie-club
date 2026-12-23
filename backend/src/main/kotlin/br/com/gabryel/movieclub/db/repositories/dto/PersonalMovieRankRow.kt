package br.com.gabryel.movieclub.db.repositories.dto

import kotlin.uuid.Uuid

data class PersonalMovieRankRow(
    val movieId: Uuid,
    val position: Int,
)
