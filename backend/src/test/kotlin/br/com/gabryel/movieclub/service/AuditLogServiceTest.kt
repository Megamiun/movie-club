package br.com.gabryel.movieclub.service

import br.com.gabryel.movieclub.db.EntityType.MOVIE_REVIEW
import br.com.gabryel.movieclub.db.repositories.EntityHistoryRepository
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import kotlin.test.Test
import kotlin.uuid.Uuid

class AuditLogServiceTest {
    private val entityHistoryRepository = mockk<EntityHistoryRepository>()
    private val auditLogService = AuditLogService(entityHistoryRepository)

    private val clubId = Uuid.random()
    private val entityId = Uuid.random()
    private val memberId = Uuid.random()

    @Test
    fun `record delegates straight to the repository`() {
        every {
            entityHistoryRepository.record(
                clubId,
                MOVIE_REVIEW,
                entityId,
                "qualityOptionId",
                memberId,
                memberId,
                mapOf("optionId" to null),
                mapOf("optionId" to "x"),
            )
        } returns Unit

        auditLogService.record(
            clubId = clubId,
            entityType = MOVIE_REVIEW,
            entityId = entityId,
            field = "qualityOptionId",
            changedBy = memberId,
            subjectMemberId = memberId,
            oldValue = mapOf("optionId" to null),
            newValue = mapOf("optionId" to "x"),
        )

        verify {
            entityHistoryRepository.record(
                clubId,
                MOVIE_REVIEW,
                entityId,
                "qualityOptionId",
                memberId,
                memberId,
                mapOf("optionId" to null),
                mapOf("optionId" to "x"),
            )
        }
    }

    @Test
    fun `record swallows a repository failure rather than propagating it`() {
        every { entityHistoryRepository.record(any(), any(), any(), any(), any(), any(), any(), any()) } throws
            RuntimeException("DB unavailable")

        // Must not throw -- a logging failure should never block the operation it's describing.
        auditLogService.record(clubId = clubId, entityType = MOVIE_REVIEW, entityId = entityId, field = "comment", changedBy = memberId)
    }
}
