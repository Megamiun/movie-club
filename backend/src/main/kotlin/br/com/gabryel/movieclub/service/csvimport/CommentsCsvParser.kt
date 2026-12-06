package br.com.gabryel.movieclub.service.csvimport

import org.apache.commons.csv.CSVFormat
import java.io.InputStream
import java.io.InputStreamReader

data class CommentsCsvRow(
    val rowNumber: Int,
    val movieTitle: String,
    val commentsByDisplayName: Map<String, String>,
)

/** Parses a `Movie Club - Movies <year> - Comments.csv` file -- a "Movie" title column followed by one column per
 * member holding that member's free-text comment (blank if none). Unlike [MoviesCsvParser], there's no IMDB id or
 * `Choice` column: a row is matched to an already-imported pick by fuzzy title (see [ImportService.importComments]),
 * and each member column is a bare display name, not the "<Name>'s Rating" suffix [detectRatingColumnPairs] looks for. */
object CommentsCsvParser {
    private const val TITLE_COLUMN = "Movie"

    fun parse(input: InputStream): List<CommentsCsvRow> {
        val parser = CSVFormat.DEFAULT
            .builder()
            .setHeader()
            .setSkipHeaderRecord(true)
            .build()
            .parse(InputStreamReader(input, Charsets.UTF_8))

        val memberColumns = parser.headerNames.filterNot { it == TITLE_COLUMN }

        return parser.records.mapNotNull { record ->
            val title = naToNull(record.getOrEmpty(TITLE_COLUMN)) ?: return@mapNotNull null
            CommentsCsvRow(
                rowNumber = record.recordNumber.toInt(),
                movieTitle = title,
                commentsByDisplayName = memberColumns.mapNotNull { column ->
                    naToNull(record.getOrEmpty(column))?.let { column to it }
                }.toMap(),
            )
        }
    }
}
