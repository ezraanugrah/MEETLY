package io.github.ezraanugrah.meetly.core.network

import io.github.ezraanugrah.meetly.core.network.model.ChangePasswordRequest
import io.github.ezraanugrah.meetly.core.network.model.CreateMeetingRequest
import io.github.ezraanugrah.meetly.core.network.model.DeleteMeRequest
import io.github.ezraanugrah.meetly.core.network.model.GuestRequest
import io.github.ezraanugrah.meetly.core.network.model.GuestSignedInDto
import io.github.ezraanugrah.meetly.core.network.model.JoinMeetingRequest
import io.github.ezraanugrah.meetly.core.network.model.JoinRequestPollDto
import io.github.ezraanugrah.meetly.core.network.model.JoinResponseDto
import io.github.ezraanugrah.meetly.core.network.model.LoginRequest
import io.github.ezraanugrah.meetly.core.network.model.LogoutRequest
import io.github.ezraanugrah.meetly.core.network.model.MeetingDto
import io.github.ezraanugrah.meetly.core.network.model.RefreshRequest
import io.github.ezraanugrah.meetly.core.network.model.RefreshedDto
import io.github.ezraanugrah.meetly.core.network.model.RegisterRequest
import io.github.ezraanugrah.meetly.core.network.model.SignedInDto
import io.github.ezraanugrah.meetly.core.network.model.UpdateMeRequest
import io.github.ezraanugrah.meetly.core.network.model.UserDto
import retrofit2.Call
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.HTTP
import retrofit2.http.DELETE
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.Path

/** Marks an endpoint that is called without an access token. */
@Target(AnnotationTarget.FUNCTION)
@Retention(AnnotationRetention.RUNTIME)
annotation class Public

/** The Meetly API, relative to `BuildConfig.API_BASE_URL` (ends in `/v1/`). */
interface MeetlyApi {
    @Public
    @POST("auth/register")
    suspend fun register(@Body body: RegisterRequest): SignedInDto

    @Public
    @POST("auth/login")
    suspend fun login(@Body body: LoginRequest): SignedInDto

    @Public
    @POST("auth/guest")
    suspend fun guest(@Body body: GuestRequest): GuestSignedInDto

    @POST("auth/logout")
    suspend fun logout(@Body body: LogoutRequest)

    @POST("auth/logout-all")
    suspend fun logoutAll()

    @POST("auth/password/change")
    suspend fun changePassword(@Body body: ChangePasswordRequest)

    @GET("me")
    suspend fun me(): UserDto

    @PATCH("me")
    suspend fun updateMe(@Body body: UpdateMeRequest): UserDto

    @HTTP(method = "DELETE", path = "me", hasBody = true)
    suspend fun deleteMe(@Body body: DeleteMeRequest)

    @POST("meetings")
    suspend fun createMeeting(@Body body: CreateMeetingRequest): MeetingDto

    @POST("meetings/join")
    suspend fun joinMeeting(@Body body: JoinMeetingRequest): JoinResponseDto

    @GET("join-requests/{requestId}")
    suspend fun pollJoinRequest(@Path("requestId") requestId: String): JoinRequestPollDto

    @DELETE("join-requests/{requestId}")
    suspend fun cancelJoinRequest(@Path("requestId") requestId: String)

    @POST("meetings/{meetingId}/end")
    suspend fun endMeeting(@Path("meetingId") meetingId: String)
}

/**
 * Used only by [TokenAuthenticator], on a client without the authenticator (no recursion).
 * A blocking [Call]: it runs on the authenticator's thread instead of waiting for a free slot
 * in OkHttp's dispatcher, which the requests being retried may all be holding (deadlock).
 */
interface RefreshApi {
    @Public
    @POST("auth/refresh")
    fun refresh(@Body body: RefreshRequest): Call<RefreshedDto>
}
