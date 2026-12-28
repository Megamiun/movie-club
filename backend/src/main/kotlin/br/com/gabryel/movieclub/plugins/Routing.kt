package br.com.gabryel.movieclub.plugins

import br.com.gabryel.movieclub.routing.admin.adminRoutes
import br.com.gabryel.movieclub.routing.auth.authRoutes
import br.com.gabryel.movieclub.routing.club.clubRoutes
import br.com.gabryel.movieclub.routing.dashboard.dashboardRoutes
import br.com.gabryel.movieclub.routing.mediaitem.mediaItemRoutes
import br.com.gabryel.movieclub.routing.meeting.meetingRoutes
import br.com.gabryel.movieclub.routing.member.memberRoutes
import br.com.gabryel.movieclub.routing.movie.movieRoutes
import br.com.gabryel.movieclub.routing.profile.profileRoutes
import br.com.gabryel.movieclub.routing.ranking.rankingRoutes
import br.com.gabryel.movieclub.routing.series.seriesRoutes
import br.com.gabryel.movieclub.routing.watchlist.watchlistRoutes
import br.com.gabryel.movieclub.routing.wrapped.wrappedRoutes
import br.com.gabryel.movieclub.service.AdminService
import br.com.gabryel.movieclub.service.ClubService
import br.com.gabryel.movieclub.service.DashboardService
import br.com.gabryel.movieclub.service.EpisodeService
import br.com.gabryel.movieclub.service.MediaItemService
import br.com.gabryel.movieclub.service.MeetingService
import br.com.gabryel.movieclub.service.MemberService
import br.com.gabryel.movieclub.service.MovieService
import br.com.gabryel.movieclub.service.ProfileService
import br.com.gabryel.movieclub.service.RankingService
import br.com.gabryel.movieclub.service.SeasonService
import br.com.gabryel.movieclub.service.SeriesService
import br.com.gabryel.movieclub.service.WatchlistService
import br.com.gabryel.movieclub.service.auth.JwtService
import br.com.gabryel.movieclub.service.tmdb.TmdbClient
import br.com.gabryel.movieclub.service.wrapped.WrappedService
import io.ktor.server.application.Application
import io.ktor.server.response.respondText
import io.ktor.server.routing.get
import io.ktor.server.routing.routing
import io.micrometer.prometheusmetrics.PrometheusMeterRegistry

fun Application.configureRouting(
    jwtService: JwtService,
    memberService: MemberService,
    clubService: ClubService,
    meetingService: MeetingService,
    movieService: MovieService,
    seriesService: SeriesService,
    seasonService: SeasonService,
    episodeService: EpisodeService,
    watchlistService: WatchlistService,
    adminService: AdminService,
    tmdbClient: TmdbClient,
    mediaItemService: MediaItemService,
    meterRegistry: PrometheusMeterRegistry,
    dashboardService: DashboardService,
    rankingService: RankingService,
    profileService: ProfileService,
    wrappedService: WrappedService,
) {
    routing {
        get("/health") {
            call.respondText("OK")
        }

        // Unauthenticated like /health -- request metrics aren't user data, and there's no auth'd monitoring stack yet.
        get("/metrics") {
            call.respondText(meterRegistry.scrape())
        }

        authRoutes(jwtService, memberService)
        memberRoutes(memberService)
        clubRoutes(clubService)
        meetingRoutes(meetingService)
        movieRoutes(movieService, watchlistService)
        seriesRoutes(seriesService, seasonService, episodeService)
        watchlistRoutes(watchlistService)
        adminRoutes(adminService)
        mediaItemRoutes(tmdbClient, mediaItemService)
        dashboardRoutes(dashboardService)
        rankingRoutes(rankingService)
        profileRoutes(profileService, memberService)
        wrappedRoutes(wrappedService)
    }
}
