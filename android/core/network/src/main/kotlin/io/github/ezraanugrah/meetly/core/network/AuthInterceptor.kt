package io.github.ezraanugrah.meetly.core.network

import kotlinx.coroutines.runBlocking
import okhttp3.Interceptor
import okhttp3.Request
import okhttp3.Response
import retrofit2.Invocation
import javax.inject.Inject

internal const val AUTHORIZATION = "Authorization"

internal fun Request.isPublicEndpoint(): Boolean =
    tag(Invocation::class.java)?.method()?.isAnnotationPresent(Public::class.java) == true

internal fun Request.withAccessToken(token: String): Request =
    newBuilder().header(AUTHORIZATION, "Bearer $token").build()

/** Adds the current access token to every request except [Public] endpoints. */
class AuthInterceptor @Inject constructor(private val tokenStore: TokenStore) : Interceptor {
    override fun intercept(chain: Interceptor.Chain): Response {
        val request = chain.request()
        if (request.isPublicEndpoint() || request.header(AUTHORIZATION) != null) {
            return chain.proceed(request)
        }
        // OkHttp calls interceptors on its own background threads, so blocking here is fine;
        // the store keeps the session in memory after the first read.
        val token = runBlocking { tokenStore.current() }?.accessToken
        return chain.proceed(if (token != null) request.withAccessToken(token) else request)
    }
}
